const findButton = document.querySelector('#findBtn');
const toast = document.querySelector('#toast');
const modal = document.querySelector('#chatModal');
const closeChat = document.querySelector('#closeChat');
const moodPicker = document.querySelector('#moodPicker');
const matchBody = document.querySelector('#matchBody');
const messageForm = document.querySelector('#messageForm');
const messageInput = document.querySelector('#messageInput');
const chatTitle = document.querySelector('#chatTitle');
const staticPages = location.hostname.endsWith('github.io');
const CHAT_SERVER_URL = staticPages ? 'https://heymate-chat.onrender.com' : location.origin;
const socket = typeof io !== 'undefined'
  ? io(CHAT_SERVER_URL, { transports: ['websocket', 'polling'], timeout: 60000 })
  : null;
let matchingMood = null;

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 2600);
}

function openChat() {
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  moodPicker.style.display = 'flex';
  matchBody.innerHTML = '';
  messageInput.disabled = false;
  document.body.classList.add('modal-open');
}

function closeConnection() {
  matchingMood = null;
  if (socket) socket.emit('leave');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

findButton?.addEventListener('click', openChat);
closeChat?.addEventListener('click', closeConnection);
modal?.addEventListener('click', event => { if (event.target === modal) closeConnection(); });

socket?.on('connect_error', () => {
  if (matchingMood) {
    chatTitle.textContent = 'Reconnecting to chat…';
    showToast('The chat server is reconnecting. Please keep this window open.');
  }
});

socket?.on('connect', () => {
  if (!matchingMood) return;
  chatTitle.textContent = 'Finding a stranger…';
  socket.emit('find', { mood: matchingMood });
});

socket?.on('status', status => {
  chatTitle.textContent = status.type === 'waiting' ? 'Waiting for someone…' : 'Finding a stranger';
  matchBody.innerHTML = '<div class="waiting-state"><span></span><p>Looking for someone who wants to talk…</p></div>';
});

socket?.on('matched', () => {
  matchingMood = null;
  chatTitle.textContent = 'You’re connected';
  moodPicker.style.display = 'none';
  matchBody.innerHTML = '<div class="system-message">You’re chatting with a stranger. Be kind, and never share private information.</div>';
  messageInput.focus();
});

socket?.on('message', payload => {
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble stranger';
  bubble.textContent = payload.text;
  matchBody.appendChild(bubble);
  matchBody.scrollTop = matchBody.scrollHeight;
});

socket?.on('typing', typing => {
  let indicator = document.querySelector('.typing-indicator');
  if (typing && !indicator) {
    indicator = document.createElement('div');
    indicator.className = 'typing-indicator';
    indicator.textContent = 'Stranger is typing…';
    matchBody.appendChild(indicator);
  } else if (!typing && indicator) indicator.remove();
});

socket?.on('ended', payload => {
  matchingMood = null;
  chatTitle.textContent = 'Chat ended';
  moodPicker.style.display = 'none';
  const ended = document.createElement('div');
  ended.className = 'system-message';
  ended.textContent = payload.reason;
  matchBody.appendChild(ended);
  messageInput.disabled = true;
});

moodPicker?.querySelectorAll('[data-mood]').forEach(button => {
  button.addEventListener('click', () => {
    if (!socket) {
      chatTitle.textContent = 'Chat service unavailable';
      showToast('Chat could not be initialized. Refresh and try again.');
      return;
    }
    matchingMood = button.dataset.mood;
    moodPicker.querySelectorAll('button').forEach(item => item.classList.remove('selected'));
    button.classList.add('selected');
    chatTitle.textContent = 'Finding a stranger…';
    matchBody.innerHTML = '<div class="waiting-state"><span></span><p>Connecting to Heymate…</p></div>';
    if (socket.connected) socket.emit('find', { mood: matchingMood });
    else socket.connect();
  });
});

messageForm?.addEventListener('submit', event => {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !socket?.connected) return;
  socket.emit('message', { text });
  const bubble = document.createElement('div');
  bubble.className = 'chat-bubble me';
  bubble.textContent = text;
  matchBody.appendChild(bubble);
  messageInput.value = '';
  matchBody.scrollTop = matchBody.scrollHeight;
});

let typingTimer;
messageInput?.addEventListener('input', () => {
  socket?.emit('typing', true);
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(() => socket?.emit('typing', false), 700);
});

document.querySelector('#reportBtn')?.addEventListener('click', async () => {
  const reason = window.prompt('Why are you reporting this person?', 'Harassment');
  if (!reason) return;
  try {
    const response = await fetch(`${CHAT_SERVER_URL}/api/report`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason, deviceId: navigator.userAgent }) });
    if (!response.ok) throw new Error(`Report request failed: ${response.status}`);
    showToast('Report submitted');
  } catch (_) { showToast('Could not submit report'); }
});

document.querySelectorAll('.icebreaker').forEach(button => {
  button.addEventListener('click', () => showToast('Icebreaker copied — keep the conversation flowing'));
});
