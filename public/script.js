const findButton = document.querySelector('#findBtn');
const toast = document.querySelector('#toast');
const modal = document.querySelector('#chatModal');
const closeChat = document.querySelector('#closeChat');
const moodPicker = document.querySelector('#moodPicker');
const matchBody = document.querySelector('#matchBody');
const messageForm = document.querySelector('#messageForm');
const messageInput = document.querySelector('#messageInput');
const chatTitle = document.querySelector('#chatTitle');
const recordVoiceButton = document.querySelector('#recordVoice');
const voiceControls = document.querySelector('#voiceControls');
const voiceStatus = document.querySelector('#voiceStatus');
const voicePreview = document.querySelector('#voicePreview');
const sendVoiceButton = document.querySelector('#sendVoice');
const cancelVoiceButton = document.querySelector('#cancelVoice');
const staticPages = location.hostname.endsWith('github.io');
const CHAT_SERVER_URL = staticPages ? 'https://heymate-chat.onrender.com' : location.origin;
const socket = typeof io !== 'undefined'
  ? io(CHAT_SERVER_URL, { transports: ['websocket', 'polling'], timeout: 60000 })
  : null;
const MAX_VOICE_DURATION_SECONDS = 60;
const MAX_VOICE_SIZE_BYTES = 700 * 1024;
let matchingMood = null;
let recorder = null;
let recordingStream = null;
let recordingChunks = [];
let recordingStartedAt = 0;
let recordingTimer = null;
let discardRecording = false;
let currentRecording = null;
let previewUrl = null;
const audioUrls = new Set();

function showToast(text) {
  toast.textContent = text;
  toast.classList.add('show');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('show'), 2600);
}

function openChat() {
  clearVoiceState();
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  moodPicker.style.display = 'flex';
  matchBody.innerHTML = '';
  messageInput.disabled = false;
  document.body.classList.add('modal-open');
}

function closeConnection() {
  matchingMood = null;
  clearVoiceState();
  if (socket) socket.emit('leave');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

function stopRecordingStream() {
  window.clearInterval(recordingTimer);
  recordingTimer = null;
  recordingStream?.getTracks().forEach(track => track.stop());
  recordingStream = null;
}

function releaseAudioUrl(url) {
  if (!url) return;
  URL.revokeObjectURL(url);
  audioUrls.delete(url);
}

function clearVoiceDraft() {
  discardRecording = true;
  if (recorder?.state === 'recording') recorder.stop();
  stopRecordingStream();
  recordingChunks = [];
  currentRecording = null;
  recorder = null;
  if (previewUrl) releaseAudioUrl(previewUrl);
  previewUrl = null;
  voicePreview.pause();
  voicePreview.removeAttribute('src');
  voicePreview.hidden = true;
  voiceControls.hidden = true;
  sendVoiceButton.disabled = true;
  cancelVoiceButton.disabled = false;
  recordVoiceButton.disabled = false;
  recordVoiceButton.textContent = '🎙️';
  recordVoiceButton.setAttribute('aria-label', 'Record voice note');
}

function clearVoiceState() {
  clearVoiceDraft();
  audioUrls.forEach(url => URL.revokeObjectURL(url));
  audioUrls.clear();
}

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function setRecordingStatus() {
  const seconds = Math.min(MAX_VOICE_DURATION_SECONDS, (Date.now() - recordingStartedAt) / 1000);
  voiceStatus.textContent = `Recording voice note · ${formatDuration(seconds)} / 01:00`;
}

async function startVoiceRecording() {
  if (!socket?.connected) {
    showToast('Connect to someone before recording a voice note.');
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    showToast('Voice recording is not supported in this browser.');
    return;
  }

  recordVoiceButton.disabled = true;
  recordVoiceButton.setAttribute('aria-label', 'Waiting for microphone permission');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    recordVoiceButton.disabled = false;
    recordVoiceButton.setAttribute('aria-label', 'Record voice note');
    const message = error.name === 'NotAllowedError' || error.name === 'SecurityError'
      ? 'Allow microphone access in your browser to record a voice note.'
      : 'Could not access a microphone. Check your device and try again.';
    showToast(message);
    return;
  }

  if (!modal.classList.contains('open') || !socket.connected) {
    stream.getTracks().forEach(track => track.stop());
    recordVoiceButton.disabled = false;
    recordVoiceButton.setAttribute('aria-label', 'Record voice note');
    showToast('The chat ended before recording could start.');
    return;
  }

  recordVoiceButton.disabled = false;
  recordingStream = stream;
  recordingChunks = [];
  discardRecording = false;
  const mimeType = typeof MediaRecorder.isTypeSupported === 'function'
    ? ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
      .find(type => MediaRecorder.isTypeSupported(type))
    : undefined;

  try {
    recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorder.addEventListener('dataavailable', event => {
      if (event.data.size) recordingChunks.push(event.data);
    });
    recorder.addEventListener('stop', () => {
      stopRecordingStream();
      recordVoiceButton.disabled = false;
      recordVoiceButton.textContent = '🎙️';
      recordVoiceButton.setAttribute('aria-label', 'Record voice note');
      if (discardRecording) {
        voiceControls.hidden = true;
        recordingChunks = [];
        return;
      }

      const recording = new Blob(recordingChunks, { type: recorder.mimeType || 'audio/webm' });
      recordingChunks = [];
      if (!recording.size) {
        voiceControls.hidden = true;
        showToast('No audio was recorded. Please try again.');
        return;
      }
      if (recording.size > MAX_VOICE_SIZE_BYTES) {
        voiceControls.hidden = true;
        showToast('That voice note is too large to send. Please record a shorter note.');
        return;
      }

      currentRecording = recording;
      previewUrl = URL.createObjectURL(recording);
      audioUrls.add(previewUrl);
      voicePreview.src = previewUrl;
      voicePreview.hidden = false;
      voiceStatus.textContent = `Voice note ready · ${formatDuration((Date.now() - recordingStartedAt) / 1000)}`;
      sendVoiceButton.disabled = false;
    }, { once: true });
    recorder.addEventListener('error', () => {
      discardRecording = true;
      stopRecordingStream();
      voiceControls.hidden = true;
      recordVoiceButton.disabled = false;
      showToast('Recording failed. Please try again.');
    }, { once: true });
    recorder.start(250);
  } catch (error) {
    stopRecordingStream();
    recorder = null;
    voiceControls.hidden = true;
    recordVoiceButton.disabled = false;
    recordVoiceButton.setAttribute('aria-label', 'Record voice note');
    showToast('Could not start recording. Please try again.');
    return;
  }

  recordingStartedAt = Date.now();
  voiceControls.hidden = false;
  voicePreview.hidden = true;
  sendVoiceButton.disabled = true;
  recordVoiceButton.textContent = '■';
  recordVoiceButton.setAttribute('aria-label', 'Stop recording');
  setRecordingStatus();
  recordingTimer = window.setInterval(() => {
    setRecordingStatus();
    if (Date.now() - recordingStartedAt >= MAX_VOICE_DURATION_SECONDS * 1000) recorder?.stop();
  }, 250);
}

function addVoiceMessage(audio, mimeType, duration, sender) {
  const blob = audio instanceof Blob ? audio : new Blob([audio], { type: mimeType });
  const url = URL.createObjectURL(blob);
  audioUrls.add(url);
  const bubble = document.createElement('div');
  bubble.className = `chat-bubble voice-bubble ${sender}`;
  const label = document.createElement('span');
  label.className = 'voice-label';
  label.textContent = `Voice note · ${formatDuration(duration)}`;
  const player = document.createElement('audio');
  player.controls = true;
  player.preload = 'metadata';
  player.src = url;
  bubble.append(label, player);
  matchBody.appendChild(bubble);
  matchBody.scrollTop = matchBody.scrollHeight;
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
  clearVoiceDraft();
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

socket?.on('voice-note', payload => {
  if (!payload?.audio || typeof payload.mimeType !== 'string') return;
  addVoiceMessage(payload.audio, payload.mimeType, payload.duration, 'stranger');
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
  clearVoiceDraft();
  chatTitle.textContent = 'Chat ended';
  moodPicker.style.display = 'none';
  const ended = document.createElement('div');
  ended.className = 'system-message';
  ended.textContent = payload.reason;
  matchBody.appendChild(ended);
  messageInput.disabled = true;
});

recordVoiceButton?.addEventListener('click', () => {
  if (recorder?.state === 'recording') {
    recorder.stop();
    recordVoiceButton.disabled = true;
    recordVoiceButton.setAttribute('aria-label', 'Finishing recording');
    return;
  }
  startVoiceRecording();
});

cancelVoiceButton?.addEventListener('click', () => {
  discardRecording = true;
  if (recorder?.state === 'recording') {
    recordVoiceButton.disabled = true;
    recorder.stop();
  } else clearVoiceDraft();
});

sendVoiceButton?.addEventListener('click', async () => {
  if (!currentRecording || !socket?.connected) {
    showToast('Reconnect before sending your voice note.');
    return;
  }

  const recording = currentRecording;
  sendVoiceButton.disabled = true;
  cancelVoiceButton.disabled = true;
  const duration = Math.max(1, Math.min(MAX_VOICE_DURATION_SECONDS, Math.round((Date.now() - recordingStartedAt) / 1000)));
  const audio = await recording.arrayBuffer();
  socket.timeout(10000).emit('voice-note', {
    audio,
    mimeType: recording.type || 'audio/webm',
    duration
  }, (error, response) => {
    if (error || !response?.ok) {
      sendVoiceButton.disabled = false;
      cancelVoiceButton.disabled = false;
      showToast(response?.error || 'Voice note could not be sent. Please try again.');
      return;
    }

    addVoiceMessage(recording, recording.type, duration, 'me');
    showToast('Voice note sent');
    clearVoiceDraft();
  });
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
