const communityRoot = location.hostname.endsWith('github.io')
  ? 'https://heymate-chat.onrender.com'
  : location.origin;
const communityMoods = {
  happy: { emoji: '😄', label: 'Happy' },
  sad: { emoji: '😢', label: 'Sad' },
  tired: { emoji: '🥱', label: 'Tired' },
  bored: { emoji: '😑', label: 'Bored' },
  nervous: { emoji: '😬', label: 'Nervous' },
  calm: { emoji: '😌', label: 'Calm' },
  hopeful: { emoji: '🤞', label: 'Hopeful' },
  mixed: { emoji: '🫠', label: 'Mixed' }
};
const feelingDialog = document.querySelector('#feelingDialog');
const feelingForm = document.querySelector('#feelingForm');
const feelingText = document.querySelector('#feelingText');
const feelingStatus = document.querySelector('#feelingStatus');
const feelingsFeed = document.querySelector('#feelingsFeed');
const moodMapPins = document.querySelector('#moodMapPins');
const notificationCount = document.querySelector('#notificationCount');
const notificationsDialog = document.querySelector('#communityNotifications');
const notificationsFeed = document.querySelector('#notificationsFeed');
const planeCatchDialog = document.querySelector('#planeCatchDialog');
const planeReplyForm = document.querySelector('#planeReplyForm');
const planeReplyStatus = document.querySelector('#planeReplyStatus');
const kindWordDialog = document.querySelector('#kindWordDialog');
const kindWordForm = document.querySelector('#kindWordForm');
const kindWordStatus = document.querySelector('#kindWordStatus');
const myPlanesPanel = document.querySelector('#myPlanesPanel');
const countryCodes = {
  India: 'IN',
  'United States': 'US',
  'United Kingdom': 'GB',
  Canada: 'CA',
  Australia: 'AU',
  Brazil: 'BR',
  France: 'FR',
  Germany: 'DE',
  Japan: 'JP',
  Nigeria: 'NG',
  'South Africa': 'ZA',
  Mexico: 'MX',
  Indonesia: 'ID',
  Pakistan: 'PK'
};
let communityMood = 'happy';
let viewingOwnNotes = false;
let selectedKindWordNote = null;
let caughtPlane = null;
let planeType = 'ask';
let notesCache = [];

function getCommunityIdentity() {
  const key = 'heymate-community-id';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

const communityIdentity = getCommunityIdentity();

function showCommunityToast(text) {
  const toast = document.querySelector('#toast');
  if (!toast) return;
  toast.textContent = text;
  toast.classList.add('show');
  window.clearTimeout(showCommunityToast.timer);
  showCommunityToast.timer = window.setTimeout(() => toast.classList.remove('show'), 3200);
}

async function communityRequest(endpoint, options = {}) {
  const response = await fetch(`${communityRoot}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
  return result;
}

function formatTimeAgo(timestamp) {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function createText(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function setFormStatus(element, message) {
  element.textContent = message;
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

function getSelectedCountry(checkboxSelector, countrySelector) {
  const enabled = document.querySelector(checkboxSelector).checked;
  const country = document.querySelector(countrySelector).value;
  if (enabled && !country) throw new Error('Choose a country, or leave country sharing turned off.');
  return { showCountry: enabled, country: enabled ? country : '' };
}

function getFilteredNotes() {
  return notesCache.filter(note => !viewingOwnNotes || note.isMine);
}

function renderMapPins(notes) {
  moodMapPins.replaceChildren();
  notes.slice(0, 24).forEach(note => {
    let hash = 0;
    for (const character of note.id) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
    const mood = communityMoods[note.mood] || communityMoods.mixed;
    const pin = createText('button', 'mood-pin');
    pin.type = 'button';
    pin.setAttribute('aria-label', `Open ${mood.label.toLowerCase()} note from ${formatTimeAgo(note.createdAt)}`);
    pin.style.left = `${12 + (hash % 760) / 10}%`;
    pin.style.top = `${14 + ((hash >>> 8) % 600) / 10}%`;
    pin.addEventListener('click', () => {
      const card = document.getElementById(`feeling-${note.id}`);
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card?.focus({ preventScroll: true });
    });
    moodMapPins.appendChild(pin);
  });
}

function renderNotes(notes) {
  feelingsFeed.replaceChildren();
  const visibleNotes = viewingOwnNotes ? notes.filter(note => note.isMine) : notes;
  document.querySelector('#mapNoteCount').textContent = `${visibleNotes.length} ${visibleNotes.length === 1 ? 'note' : 'notes'}`;
  renderMapPins(visibleNotes);

  if (!visibleNotes.length) {
    feelingsFeed.appendChild(createText('p', 'feed-empty', viewingOwnNotes
      ? 'Your shared notes will appear here. They are kept on this browser and disappear after a day.'
      : 'No notes match this view yet. Leave the first small thought.'));
    return;
  }

  visibleNotes.forEach(note => {
    const mood = communityMoods[note.mood] || communityMoods.mixed;
    const card = createText('article', 'feeling-card');
    card.id = `feeling-${note.id}`;
    card.tabIndex = -1;
    card.dataset.noteId = note.id;

    const head = createText('div', 'feeling-card-head');
    head.appendChild(createText('span', 'feeling-emoji', mood.emoji));
    const meta = createText('span', 'feeling-meta');
    meta.appendChild(createText('strong', '', note.isMine ? `You · ${mood.label}` : mood.label));
    const locationLabel = note.country ? `${note.country} · ` : '';
    meta.appendChild(createText('small', '', `${locationLabel}${formatTimeAgo(note.createdAt)} · expires in 24h`));
    head.appendChild(meta);
    card.appendChild(head);
    card.appendChild(createText('p', '', note.text));

    const actions = createText('div', 'feeling-actions');
    const sameButton = createText('button', '', `♡ Same here · ${note.sameHereCount}`);
    sameButton.type = 'button';
    sameButton.setAttribute('aria-pressed', String(note.reacted));
    sameButton.addEventListener('click', () => toggleSameHere(note));
    actions.appendChild(sameButton);

    if (note.isMine) {
      actions.appendChild(createText('span', 'kind-word-count', `${note.replyCount} kind ${note.replyCount === 1 ? 'word' : 'words'}`));
    } else {
      const kindButton = createText('button', '', 'Send a kind word');
      kindButton.type = 'button';
      kindButton.addEventListener('click', () => openKindWord(note));
      actions.appendChild(kindButton);
      const reportButton = createText('button', 'report-note', 'Report');
      reportButton.type = 'button';
      reportButton.addEventListener('click', () => reportFeeling(note));
      actions.appendChild(reportButton);
    }
    card.appendChild(actions);

    if (note.isMine && note.replies.length) {
      const replies = createText('div', 'feeling-replies');
      note.replies.forEach(reply => replies.appendChild(createText('p', '', reply.text)));
      card.appendChild(replies);
    }
    feelingsFeed.appendChild(card);
  });
}

async function loadFeelings() {
  feelingsFeed.replaceChildren(createText('p', 'feed-empty', 'Loading notes…'));
  try {
    const query = new URLSearchParams({ ownerId: communityIdentity });
    const mood = document.querySelector('#moodFilter').value;
    const language = document.querySelector('#languageFilter').value;
    if (mood) query.set('mood', mood);
    if (language) query.set('language', language);
    const result = await communityRequest(`/api/feelings?${query}`);
    notesCache = result.notes;
    renderNotes(getFilteredNotes());
  } catch (error) {
    feelingsFeed.replaceChildren(createText('p', 'feed-empty', error.message));
    document.querySelector('#mapNoteCount').textContent = 'Map unavailable';
  }
}

async function toggleSameHere(note) {
  try {
    await communityRequest(`/api/feelings/${encodeURIComponent(note.id)}/same-here`, {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity })
    });
    await Promise.all([loadFeelings(), loadNotificationCount()]);
  } catch (error) {
    showCommunityToast(error.message);
  }
}

function openKindWord(note) {
  selectedKindWordNote = note;
  kindWordForm.reset();
  setFormStatus(kindWordStatus, '');
  openDialog(kindWordDialog);
  document.querySelector('#kindWordText').focus();
}

async function reportFeeling(note) {
  const reason = window.prompt('Why are you reporting this note?', 'Inappropriate or harmful content');
  if (!reason) return;
  try {
    await communityRequest(`/api/feelings/${encodeURIComponent(note.id)}/report`, {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity, reason })
    });
    showCommunityToast('Report received. Thank you for helping keep this space safe.');
  } catch (error) {
    showCommunityToast(error.message);
  }
}

async function loadNotificationCount() {
  try {
    const query = new URLSearchParams({ ownerId: communityIdentity });
    const { notifications } = await communityRequest(`/api/community/notifications?${query}`);
    const unread = notifications.filter(item => !item.read).length;
    notificationCount.textContent = String(unread);
    notificationCount.hidden = unread === 0;
  } catch (error) {
    showCommunityToast(error.message);
  }
}

function renderNotifications(notifications) {
  notificationsFeed.replaceChildren();
  if (!notifications.length) {
    notificationsFeed.appendChild(createText('p', 'feed-empty', 'Nothing new yet. Same-here waves and kind words for your notes will appear here.'));
    return;
  }
  notifications.forEach(item => {
    const text = item.kind === 'same' ? 'Someone felt the same about your note.'
      : item.kind === 'plane' ? 'Someone sent a kind reply to your paper plane.'
        : 'Someone left a kind word on your note.';
    const notification = createText('p', `notification-item${item.read ? '' : ' unread'}`, `${text} · ${formatTimeAgo(item.createdAt)}`);
    notificationsFeed.appendChild(notification);
  });
}

async function openNotifications() {
  openDialog(notificationsDialog);
  notificationsFeed.replaceChildren(createText('p', 'feed-empty', 'Loading your waves…'));
  try {
    const query = new URLSearchParams({ ownerId: communityIdentity });
    const { notifications } = await communityRequest(`/api/community/notifications?${query}`);
    renderNotifications(notifications);
    await communityRequest('/api/community/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity })
    });
    await loadNotificationCount();
  } catch (error) {
    notificationsFeed.replaceChildren(createText('p', 'feed-empty', error.message));
  }
}

function selectFeelingMood(button) {
  communityMood = button.dataset.feelingMood;
  document.querySelectorAll('[data-feeling-mood]').forEach(item => {
    item.setAttribute('aria-pressed', String(item === button));
  });
}

document.querySelector('#openFeeling').addEventListener('click', () => {
  feelingForm.reset();
  communityMood = 'happy';
  document.querySelectorAll('[data-feeling-mood]').forEach(item => {
    item.setAttribute('aria-pressed', String(item.dataset.feelingMood === communityMood));
  });
  document.querySelector('#feelingCountry').hidden = true;
  document.querySelector('#feelingCount').textContent = '0 / 280';
  setFormStatus(feelingStatus, '');
  openDialog(feelingDialog);
  feelingText.focus();
});

document.querySelectorAll('[data-feeling-mood]').forEach(button => {
  button.addEventListener('click', () => selectFeelingMood(button));
});

feelingText.addEventListener('input', () => {
  document.querySelector('#feelingCount').textContent = `${feelingText.value.length} / 280`;
});

document.querySelector('#feelingShowCountry').addEventListener('change', event => {
  const country = document.querySelector('#feelingCountry');
  country.hidden = !event.target.checked;
  if (!event.target.checked) country.value = '';
});

feelingForm.addEventListener('submit', async event => {
  event.preventDefault();
  setFormStatus(feelingStatus, '');
  try {
    const countryOptions = getSelectedCountry('#feelingShowCountry', '#feelingCountry');
    await communityRequest('/api/feelings', {
      method: 'POST',
      body: JSON.stringify({
        ownerId: communityIdentity,
        mood: communityMood,
        text: feelingText.value,
        language: document.querySelector('#feelingLanguage').value,
        ...countryOptions
      })
    });
    closeDialog(feelingDialog);
    showCommunityToast('Your note is on the map for the next 24 hours.');
    viewingOwnNotes = true;
    document.querySelector('#toggleMyFeelings').setAttribute('aria-pressed', 'true');
    document.querySelector('#toggleMyFeelings').textContent = 'All notes';
    document.querySelector('#feedHeading').textContent = 'My notes';
    await loadFeelings();
  } catch (error) {
    setFormStatus(feelingStatus, error.message);
  }
});

document.querySelector('#toggleMyFeelings').addEventListener('click', event => {
  viewingOwnNotes = !viewingOwnNotes;
  event.currentTarget.setAttribute('aria-pressed', String(viewingOwnNotes));
  event.currentTarget.textContent = viewingOwnNotes ? 'All notes' : 'My notes';
  document.querySelector('#feedHeading').textContent = viewingOwnNotes ? 'My notes' : 'Around the world';
  renderNotes(getFilteredNotes());
});

document.querySelector('#moodFilter').addEventListener('change', loadFeelings);
document.querySelector('#languageFilter').addEventListener('change', loadFeelings);
document.querySelector('#refreshFeelings').addEventListener('click', loadFeelings);
document.querySelector('#pauseMap').addEventListener('click', event => {
  const paused = event.currentTarget.getAttribute('aria-pressed') !== 'true';
  event.currentTarget.setAttribute('aria-pressed', String(paused));
  event.currentTarget.setAttribute('aria-label', paused ? 'Resume map marker animations' : 'Pause map marker animations');
  document.querySelector('#moodMap').classList.toggle('paused', paused);
});
document.querySelector('#expandMap').addEventListener('click', event => {
  const expanded = event.currentTarget.getAttribute('aria-pressed') !== 'true';
  event.currentTarget.setAttribute('aria-pressed', String(expanded));
  event.currentTarget.setAttribute('aria-label', expanded ? 'Collapse map' : 'Expand map');
  document.querySelector('#moodMap').classList.toggle('expanded', expanded);
});
document.querySelector('#dailyQuestion').addEventListener('click', () => {
  document.querySelector('#feelingText').value = 'What’s one thing you wish someone understood? ';
  document.querySelector('#feelingText').dispatchEvent(new Event('input'));
  openDialog(feelingDialog);
  document.querySelector('#feelingText').focus();
});
document.querySelector('#openNotifications').addEventListener('click', openNotifications);

kindWordForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!selectedKindWordNote) return;
  setFormStatus(kindWordStatus, '');
  try {
    await communityRequest(`/api/feelings/${encodeURIComponent(selectedKindWordNote.id)}/kind-words`, {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity, text: document.querySelector('#kindWordText').value })
    });
    closeDialog(kindWordDialog);
    showCommunityToast('Your kind word was sent privately.');
    await loadNotificationCount();
  } catch (error) {
    setFormStatus(kindWordStatus, error.message);
  }
});

document.querySelectorAll('[data-close-dialog]').forEach(button => {
  button.addEventListener('click', () => closeDialog(button.closest('dialog')));
});

document.querySelectorAll('dialog.community-dialog').forEach(dialog => {
  dialog.addEventListener('click', event => {
    if (event.target === dialog) closeDialog(dialog);
  });
});

document.querySelectorAll('[data-plane-type]').forEach(button => {
  button.addEventListener('click', () => {
    planeType = button.dataset.planeType;
    document.querySelectorAll('[data-plane-type]').forEach(item => {
      const selected = item === button;
      item.classList.toggle('selected', selected);
      item.setAttribute('aria-pressed', String(selected));
    });
    document.querySelector('#planeText').placeholder = planeType === 'ask'
      ? 'What would you like to ask the world?'
      : 'What small piece of advice helped you?';
  });
});

document.querySelector('#planeText').addEventListener('input', event => {
  document.querySelector('#planeCount').textContent = `${event.target.value.length} / 180`;
});

document.querySelector('#planeShowCountry').addEventListener('change', event => {
  const country = document.querySelector('#planeCountry');
  country.hidden = !event.target.checked;
  if (!event.target.checked) country.value = '';
});

const planeIdeas = {
  ask: [
    'What is something small that made today better?',
    'What would you tell your younger self?',
    'What helps you feel at home in a new place?',
    'What is a song you return to when life feels loud?'
  ],
  advice: [
    'A gentle reminder you wish you had heard sooner:',
    'One small thing that helped when you felt stuck:',
    'A lesson you learned the slow way:',
    'Something kind you would tell a stranger today:'
  ]
};

document.querySelector('#planeIdea').addEventListener('click', () => {
  const ideas = planeIdeas[planeType];
  document.querySelector('#planeText').value = ideas[Math.floor(Math.random() * ideas.length)];
  document.querySelector('#planeText').dispatchEvent(new Event('input'));
  document.querySelector('#planeText').focus();
});

document.querySelector('#sendPlane').addEventListener('click', async () => {
  const button = document.querySelector('#sendPlane');
  button.disabled = true;
  try {
    const countryOptions = getSelectedCountry('#planeShowCountry', '#planeCountry');
    await communityRequest('/api/planes', {
      method: 'POST',
      body: JSON.stringify({
        ownerId: communityIdentity,
        type: planeType,
        text: document.querySelector('#planeText').value,
        ...countryOptions
      })
    });
    document.querySelector('#planeText').value = '';
    document.querySelector('#planeCount').textContent = '0 / 180';
    showCommunityToast('Your plane is on its way. It can be caught for 72 hours.');
    await loadMyPlanes();
  } catch (error) {
    showCommunityToast(error.message);
  } finally {
    button.disabled = false;
  }
});

document.querySelector('#catchPlane').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const result = await communityRequest('/api/planes/catch', {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity })
    });
    caughtPlane = result.plane;
    document.querySelector('#caughtPlaneText').textContent = caughtPlane.text;
    document.querySelector('#caughtPlaneCountry').textContent = caughtPlane.country || 'From somewhere, anonymously';
    planeReplyForm.reset();
    setFormStatus(planeReplyStatus, '');
    openDialog(planeCatchDialog);
    await loadMyPlanes();
  } catch (error) {
    document.querySelector('#catchPlaneHint').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

planeReplyForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!caughtPlane) return;
  setFormStatus(planeReplyStatus, '');
  try {
    await communityRequest(`/api/planes/${encodeURIComponent(caughtPlane.id)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ ownerId: communityIdentity, text: document.querySelector('#planeReplyText').value })
    });
    closeDialog(planeCatchDialog);
    showCommunityToast('Your reply is on its way back to the writer.');
    caughtPlane = null;
    await loadMyPlanes();
  } catch (error) {
    setFormStatus(planeReplyStatus, error.message);
  }
});

function renderMyPlanes(planes) {
  myPlanesPanel.replaceChildren();
  const sentColumn = createText('section');
  sentColumn.appendChild(createText('h4', '', 'Planes you sent'));
  if (!planes.sent.length) sentColumn.appendChild(createText('p', 'my-plane-item', 'Your first plane is ready to fold.'));
  planes.sent.forEach(plane => {
    const item = createText('div', 'my-plane-item', `${plane.text} · ${plane.replyCount} ${plane.replyCount === 1 ? 'reply' : 'replies'}`);
    plane.replies.forEach(reply => item.appendChild(createText('p', '', reply.text)));
    sentColumn.appendChild(item);
  });

  const caughtColumn = createText('section');
  caughtColumn.appendChild(createText('h4', '', 'Planes you caught'));
  if (!planes.caught.length) caughtColumn.appendChild(createText('p', 'my-plane-item', 'A plane you catch will be saved here on this browser.'));
  planes.caught.forEach(plane => {
    caughtColumn.appendChild(createText('p', 'my-plane-item', `${plane.text}${plane.myReply ? ` · Your reply: ${plane.myReply}` : ''}`));
  });
  myPlanesPanel.append(sentColumn, caughtColumn);
  myPlanesPanel.hidden = false;
}

async function loadMyPlanes() {
  try {
    const query = new URLSearchParams({ ownerId: communityIdentity });
    const result = await communityRequest(`/api/planes?${query}`);
    renderMyPlanes(result);
  } catch (error) {
    showCommunityToast(error.message);
  }
}

document.querySelector('#loadMyPlanes').addEventListener('click', () => {
  if (myPlanesPanel.hidden) loadMyPlanes();
  else myPlanesPanel.hidden = true;
});

loadFeelings();
loadNotificationCount();
window.setInterval(loadNotificationCount, 30000);
