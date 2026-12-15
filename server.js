const express = require('express');
const helmet = require('helmet');
const http = require('http');
const { Server } = require('socket.io');
const { v4: uuid } = require('uuid');
const path = require('path');
const fs = require('fs');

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

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'Heymate', waiting: waiting.size }));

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
server.listen(port, () => console.log(`Heymate listening on http://localhost:${port}`));
