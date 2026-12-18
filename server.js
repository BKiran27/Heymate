const express = require('express');
const helmet = require('helmet');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuid } = require('uuid');
const path = require('path');
const fs = require('fs');
const community = require('./community-store');

const app = express();
const server = http.createServer(app);
const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);
const MAX_VOICE_SIZE_BYTES = 700 * 1024;
const io = new Server(server, {
  cors: { origin: allowedOrigins.length ? allowedOrigins : false },
  maxHttpBufferSize: 800 * 1024
});

app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.vary('Origin');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(!origin || allowedOrigins.includes(origin) ? 204 : 403);
  }
  next();
});

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const waiting = new Map();
const peers = new Map();
const communityRateLimits = new Map();
const moods = new Set(['happy', 'sad', 'tired', 'bored', 'nervous', 'calm', 'hopeful', 'mixed']);
const languages = new Set(['English', 'Spanish', 'French', 'Hindi', 'Urdu', 'Other']);
const countries = new Set(['India', 'United States', 'United Kingdom', 'Canada', 'Australia', 'Brazil', 'France', 'Germany', 'Japan', 'Nigeria', 'South Africa', 'Mexico', 'Indonesia', 'Pakistan', 'Other']);

function isClientId(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value);
}

function cleanCommunityText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFC').trim().slice(0, maxLength);
}

function containsContactDetails(value) {
  return /(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i.test(value)
    || /(?:\+?\d[\d\s().-]{7,}\d)/.test(value);
}

function isRateLimited(ownerId, action, limit, windowMs) {
  const now = Date.now();
  const key = `${ownerId}:${action}`;
  const recent = (communityRateLimits.get(key) || []).filter(timestamp => timestamp > now - windowMs);
  if (recent.length >= limit) {
    communityRateLimits.set(key, recent);
    return true;
  }
  recent.push(now);
  communityRateLimits.set(key, recent);
  return false;
}

function createNotification(ownerId, fromId, noteId, kind) {
  return { id: uuid(), ownerId, fromId, noteId, kind, createdAt: Date.now(), read: false };
}

function validateCountry(value) {
  const country = typeof value === 'string' ? value.trim() : '';
  return !country || countries.has(country);
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Heymate', waiting: waiting.size }));

app.get('/api/feelings', (req, res) => {
  const { mood, language, ownerId } = req.query;
  if (mood && !moods.has(mood)) return res.status(400).json({ error: 'Choose a supported mood filter.' });
  if (language && !languages.has(language)) return res.status(400).json({ error: 'Choose a supported language filter.' });
  if (ownerId && !isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  res.json({ notes: community.listNotes({ mood, language, ownerId }) });
});

app.post('/api/feelings', (req, res) => {
  const ownerId = req.body?.ownerId;
  const mood = req.body?.mood;
  const text = cleanCommunityText(req.body?.text, 280);
  const language = req.body?.language;
  const country = req.body?.showCountry ? req.body?.country : '';
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  if (!moods.has(mood)) return res.status(400).json({ error: 'Choose a mood before posting.' });
  if (text.length < 2) return res.status(400).json({ error: 'Add a short note before posting.' });
  if (!languages.has(language)) return res.status(400).json({ error: 'Choose a language for your note.' });
  if (!validateCountry(country)) return res.status(400).json({ error: 'Choose a country from the list.' });
  if (containsContactDetails(text)) return res.status(400).json({ error: 'Please remove links and personal contact details.' });
  if (isRateLimited(ownerId, 'feeling', 4, 60 * 60 * 1000)) return res.status(429).json({ error: 'You have shared several notes recently. Please try again later.' });

  const now = Date.now();
  const note = {
    id: uuid(),
    ownerId,
    mood,
    text,
    language,
    country: country || '',
    createdAt: now,
    expiresAt: now + community.NOTE_LIFETIME_MS,
    sameHereBy: [],
    replies: []
  };
  community.addNote(note);
  res.status(201).json({ note: community.listNotes({ ownerId }).find(item => item.id === note.id) });
});

app.post('/api/feelings/:id/same-here', (req, res) => {
  const ownerId = req.body?.ownerId;
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  const note = community.getNote(req.params.id);
  if (!note) return res.status(404).json({ error: 'This note has expired or is no longer available.' });
  const active = community.toggleSameHere(note, ownerId, uuid, Date.now());
  res.json({ active, sameHereCount: note.sameHereBy.length });
});

app.post('/api/feelings/:id/kind-words', (req, res) => {
  const ownerId = req.body?.ownerId;
  const text = cleanCommunityText(req.body?.text, 160);
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  const note = community.getNote(req.params.id);
  if (!note) return res.status(404).json({ error: 'This note has expired or is no longer available.' });
  if (note.ownerId === ownerId) return res.status(400).json({ error: 'You cannot send a kind word to your own note.' });
  if (text.length < 2) return res.status(400).json({ error: 'Write a kind word before sending.' });
  if (containsContactDetails(text)) return res.status(400).json({ error: 'Please remove links and personal contact details.' });
  if (isRateLimited(ownerId, 'kind-word', 8, 60 * 60 * 1000)) return res.status(429).json({ error: 'You have sent several kind words recently. Please try again later.' });

  const createdAt = Date.now();
  const reply = { id: uuid(), ownerId, text, createdAt };
  const notification = createNotification(note.ownerId, ownerId, note.id, 'kind');
  if (!community.addKindWord(note, reply, notification)) return res.status(409).json({ error: 'This note has reached its reply limit.' });
  res.status(201).json({ reply: { id: reply.id, text, createdAt } });
});

app.post('/api/feelings/:id/report', (req, res) => {
  const ownerId = req.body?.ownerId;
  const reason = cleanCommunityText(req.body?.reason, 120);
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  if (!community.getNote(req.params.id)) return res.status(404).json({ error: 'This note has expired or is no longer available.' });
  if (reason.length < 3) return res.status(400).json({ error: 'Choose a reason for the report.' });
  if (isRateLimited(ownerId, 'community-report', 5, 24 * 60 * 60 * 1000)) return res.status(429).json({ error: 'You have sent several reports recently.' });
  community.addReport({ id: uuid(), noteId: req.params.id, ownerId, reason, createdAt: Date.now() });
  res.status(201).json({ received: true });
});

app.get('/api/community/notifications', (req, res) => {
  const ownerId = req.query.ownerId;
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  res.json({ notifications: community.listNotifications(ownerId) });
});

app.post('/api/community/notifications/read', (req, res) => {
  const ownerId = req.body?.ownerId;
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  community.markNotificationsRead(ownerId);
  res.json({ ok: true });
});

app.get('/api/planes', (req, res) => {
  const ownerId = req.query.ownerId;
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  res.json(community.listMyPlanes(ownerId));
});

app.post('/api/planes', (req, res) => {
  const ownerId = req.body?.ownerId;
  const type = req.body?.type;
  const text = cleanCommunityText(req.body?.text, 180);
  const country = req.body?.showCountry ? req.body?.country : '';
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  if (!['ask', 'advice'].includes(type)) return res.status(400).json({ error: 'Choose a paper-plane prompt type.' });
  if (text.length < 3) return res.status(400).json({ error: 'Write a little more before folding your plane.' });
  if (!validateCountry(country)) return res.status(400).json({ error: 'Choose a country from the list.' });
  if (containsContactDetails(text)) return res.status(400).json({ error: 'Please remove links and personal contact details.' });
  if (isRateLimited(ownerId, 'plane', 3, 24 * 60 * 60 * 1000)) return res.status(429).json({ error: 'You have sent several planes today. Try again tomorrow.' });

  const now = Date.now();
  const plane = {
    id: uuid(),
    ownerId,
    type,
    text,
    country: country || '',
    createdAt: now,
    expiresAt: now + community.PLANE_LIFETIME_MS,
    caughtBy: [],
    replies: []
  };
  community.addPlane(plane);
  res.status(201).json({ id: plane.id, expiresAt: plane.expiresAt });
});

app.post('/api/planes/catch', (req, res) => {
  const ownerId = req.body?.ownerId;
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  if (isRateLimited(ownerId, 'catch-plane', 20, 60 * 60 * 1000)) return res.status(429).json({ error: 'Take a short break before catching another plane.' });
  const plane = community.catchPlane(ownerId, uuid, Date.now());
  if (!plane) return res.status(404).json({ error: 'There are no planes to catch just now. Try again later.' });
  res.json({ plane });
});

app.post('/api/planes/:id/reply', (req, res) => {
  const ownerId = req.body?.ownerId;
  const text = cleanCommunityText(req.body?.text, 180);
  if (!isClientId(ownerId)) return res.status(400).json({ error: 'A valid browser identity is required.' });
  if (text.length < 3) return res.status(400).json({ error: 'Write a little more before sending your reply.' });
  if (containsContactDetails(text)) return res.status(400).json({ error: 'Please remove links and personal contact details.' });
  if (isRateLimited(ownerId, 'plane-reply', 8, 60 * 60 * 1000)) return res.status(429).json({ error: 'You have sent several replies recently. Try again later.' });
  const plane = community.getPlane(req.params.id);
  if (!plane) return res.status(404).json({ error: 'This plane is no longer available.' });
  if (!plane.caughtBy.includes(ownerId)) return res.status(403).json({ error: 'Catch this plane before replying.' });
  if (plane.replies.some(reply => reply.ownerId === ownerId)) return res.status(409).json({ error: 'You have already replied to this plane.' });
  const reply = { ownerId, text, createdAt: Date.now() };
  const notification = createNotification(plane.ownerId, ownerId, plane.id, 'plane');
  if (!community.addPlaneReply(plane, reply, notification)) return res.status(409).json({ error: 'This plane has reached its reply limit.' });
  res.status(201).json({ sent: true });
});

app.post('/api/report', (req, res) => {
  const reason = String(req.body?.reason || '').trim().slice(0, 120);
  const device = String(req.body?.deviceId || '').trim().slice(0, 80);
  if (!reason || !device) return res.status(400).json({ error: 'A reason and device ID are required.' });
  const id = uuid();
  fs.mkdirSync(path.join(__dirname, 'data'), { recursive: true });
  fs.appendFileSync(path.join(__dirname, 'data', 'reports.jsonl'), JSON.stringify({ id, reason, device, at: new Date().toISOString() }) + '\n');
  res.status(201).json({ id, received: true });
});

app.get(['/app', '/chat', '/safety', '/privacy', '/terms', '/rules'], (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function pairUsers(socket, mood) {
  const compatible = [...waiting.entries()].find(([id, entry]) => id !== socket.id && (!entry.mood || !mood || entry.mood === mood || entry.mood === 'surprise' || mood === 'surprise'));
  if (!compatible) {
    waiting.set(socket.id, { mood, name: 'Stranger', joined: Date.now() });
    socket.emit('status', { type: 'waiting' });
    return;
  }
  const [peerId, peer] = compatible;
  waiting.delete(peerId);
  peers.set(socket.id, peerId);
  peers.set(peerId, socket.id);
  const room = `chat:${uuid()}`;
  socket.join(room);
  io.sockets.sockets.get(peerId)?.join(room);
  io.to(room).emit('matched', { room, peers: 2 });
}

io.on('connection', socket => {
  socket.on('find', ({ mood = 'surprise', name = 'Stranger' } = {}) => {
    if (peers.has(socket.id) || waiting.has(socket.id)) return;
    pairUsers(socket, String(mood).slice(0, 24));
  });

  socket.on('message', payload => {
    const peerId = peers.get(socket.id);
    if (!peerId) return;
    const text = String(payload?.text || '').trim().slice(0, 1000);
    if (!text) return;
    io.to(peerId).emit('message', { id: uuid(), text, sender: 'stranger', at: Date.now() });
  });

  socket.on('voice-note', (payload, acknowledge) => {
    const respond = typeof acknowledge === 'function' ? acknowledge : () => {};
    const peerId = peers.get(socket.id);
    if (!peerId) return respond({ ok: false, error: 'You are not in an active chat.' });

    const audio = payload?.audio;
    const mimeType = String(payload?.mimeType || '').slice(0, 80);
    const duration = Number(payload?.duration);
    const validAudio = Buffer.isBuffer(audio) || audio instanceof Uint8Array;
    const validMimeType = /^audio\/(?:webm|mp4|ogg|wav)(?:;|$)/i.test(mimeType);
    if (!validAudio || audio.byteLength < 1 || audio.byteLength > MAX_VOICE_SIZE_BYTES
      || !validMimeType || !Number.isFinite(duration) || duration < 1 || duration > 60) {
      return respond({ ok: false, error: 'This voice note is invalid or too large to send.' });
    }

    io.to(peerId).emit('voice-note', {
      audio,
      mimeType,
      duration: Math.round(duration)
    });
    respond({ ok: true });
  });

  socket.on('typing', payload => {
    const peerId = peers.get(socket.id);
    if (peerId) io.to(peerId).emit('typing', Boolean(payload));
  });

  socket.on('leave', () => {
    const peerId = peers.get(socket.id);
    waiting.delete(socket.id);
    peers.delete(socket.id);
    if (peerId) {
      peers.delete(peerId);
      io.to(peerId).emit('ended', { reason: 'The other person left.' });
    }
  });

  socket.on('disconnect', () => {
    waiting.delete(socket.id);
    const peerId = peers.get(socket.id);
    if (peerId) {
      peers.delete(peerId);
      io.to(peerId).emit('ended', { reason: 'Connection lost.' });
    }
  });
});

const port = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(port, () => console.log(`Heymate listening on http://localhost:${port}`));
}

module.exports = { app, server, io };
