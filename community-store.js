const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'community.json');
const NOTE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const PLANE_LIFETIME_MS = 72 * 60 * 60 * 1000;
const NOTIFICATION_LIFETIME_MS = 35 * 24 * 60 * 60 * 1000;

function readState() {
  if (!fs.existsSync(STATE_FILE)) return { notes: [], planes: [], notifications: [], reports: [] };
  const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  if (!parsed || !Array.isArray(parsed.notes) || !Array.isArray(parsed.planes)
    || !Array.isArray(parsed.notifications) || !Array.isArray(parsed.reports)) {
    throw new Error('Community data file has an invalid shape.');
  }
  return parsed;
}

let state = readState();

function saveState() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temporary = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(state), 'utf8');
  fs.renameSync(temporary, STATE_FILE);
}

function prune(now = Date.now()) {
  const before = JSON.stringify(state);
  state.notes = state.notes.filter(note => note.expiresAt > now);
  state.planes = state.planes.filter(plane => plane.expiresAt > now);
  state.notifications = state.notifications.filter(item => item.createdAt + NOTIFICATION_LIFETIME_MS > now);
  if (before !== JSON.stringify(state)) saveState();
}

function listNotes({ mood, language, ownerId } = {}) {
  prune();
  return state.notes
    .filter(note => (!mood || note.mood === mood) && (!language || note.language === language))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(note => ({
      id: note.id,
      mood: note.mood,
      text: note.text,
      country: note.country,
      language: note.language,
      createdAt: note.createdAt,
      expiresAt: note.expiresAt,
      sameHereCount: note.sameHereBy.length,
      replyCount: note.replies.length,
      isMine: Boolean(ownerId && note.ownerId === ownerId),
      reacted: Boolean(ownerId && note.sameHereBy.includes(ownerId)),
      replies: note.ownerId === ownerId
        ? note.replies.map(reply => ({ id: reply.id, text: reply.text, createdAt: reply.createdAt }))
        : []
    }));
}

function getNote(id) {
  prune();
  return state.notes.find(note => note.id === id);
}

function addNote(note) {
  state.notes.push(note);
  saveState();
}

function toggleSameHere(note, ownerId, idFactory, now) {
  const index = note.sameHereBy.indexOf(ownerId);
  if (index >= 0) {
    note.sameHereBy.splice(index, 1);
    state.notifications = state.notifications.filter(item => !(item.noteId === note.id && item.ownerId === note.ownerId && item.fromId === ownerId && item.kind === 'same'));
    saveState();
    return false;
  }
  note.sameHereBy.push(ownerId);
  if (note.ownerId !== ownerId) {
    state.notifications.push({ id: idFactory(), ownerId: note.ownerId, fromId: ownerId, noteId: note.id, kind: 'same', createdAt: now, read: false });
  }
  saveState();
  return true;
}

function addKindWord(note, reply, notification, maxReplies = 10) {
  if (note.replies.length >= maxReplies) return false;
  note.replies.push(reply);
  state.notifications.push(notification);
  saveState();
  return true;
}

function addReport(report) {
  state.reports.push(report);
  saveState();
}

function listNotifications(ownerId) {
  prune();
  return state.notifications
    .filter(item => item.ownerId === ownerId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map(({ id, noteId, kind, createdAt, read }) => ({ id, noteId, kind, createdAt, read }));
}

function markNotificationsRead(ownerId) {
  for (const item of state.notifications) {
    if (item.ownerId === ownerId) item.read = true;
  }
  saveState();
}

function addPlane(plane) {
  state.planes.push(plane);
  saveState();
}

function getPlane(id) {
  prune();
  return state.planes.find(plane => plane.id === id);
}

function catchPlane(ownerId, idFactory, now) {
  prune(now);
  const available = state.planes.filter(plane => plane.ownerId !== ownerId
    && plane.caughtBy.length < 3 && !plane.caughtBy.includes(ownerId));
  if (!available.length) return null;
  const plane = available[Math.floor(Math.random() * available.length)];
  plane.caughtBy.push(ownerId);
  saveState();
  return {
    id: plane.id,
    type: plane.type,
    text: plane.text,
    country: plane.country,
    createdAt: plane.createdAt,
    expiresAt: plane.expiresAt
  };
}

function addPlaneReply(plane, reply, notification) {
  if (plane.replies.length >= 3 || plane.replies.some(item => item.ownerId === reply.ownerId)) return false;
  plane.replies.push(reply);
  state.notifications.push(notification);
  saveState();
  return true;
}

function listMyPlanes(ownerId) {
  prune();
  return {
    sent: state.planes.filter(plane => plane.ownerId === ownerId).map(plane => ({
      id: plane.id,
      type: plane.type,
      text: plane.text,
      country: plane.country,
      createdAt: plane.createdAt,
      expiresAt: plane.expiresAt,
      replyCount: plane.replies.length,
      replies: plane.replies.map(reply => ({ text: reply.text, createdAt: reply.createdAt }))
    })),
    caught: state.planes.filter(plane => plane.caughtBy.includes(ownerId)).map(plane => ({
      id: plane.id,
      type: plane.type,
      text: plane.text,
      country: plane.country,
      createdAt: plane.createdAt,
      myReply: plane.replies.find(reply => reply.ownerId === ownerId)?.text || null
    }))
  };
}

module.exports = {
  NOTE_LIFETIME_MS,
  PLANE_LIFETIME_MS,
  listNotes,
  getNote,
  addNote,
  toggleSameHere,
  addKindWord,
  addReport,
  listNotifications,
  markNotificationsRead,
  addPlane,
  getPlane,
  catchPlane,
  addPlaneReply,
  listMyPlanes
};
