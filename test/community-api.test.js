const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'heymate-community-test-'));
process.env.DATA_DIR = dataDirectory;
const { server, io } = require('../server');

let baseUrl;
const authorId = 'community-author-0001';
const visitorId = 'community-visitor-01';
let noteId;
let planeId;

test.before(async () => {
  await new Promise(resolve => server.listen(0, resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise(resolve => io.close(resolve));
  fs.rmSync(dataDirectory, { recursive: true, force: true });
});

async function request(endpoint, body, method = 'POST') {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json() };
}

test('anonymous feelings can be shared, filtered, reacted to, and answered privately', async () => {
  const posted = await request('/api/feelings', {
    ownerId: authorId,
    mood: 'hopeful',
    text: 'Today felt a little lighter.',
    language: 'English',
    showCountry: true,
    country: 'India'
  });
  assert.equal(posted.status, 201);
  noteId = posted.data.note.id;
  assert.equal(posted.data.note.country, 'India');
  assert.equal(posted.data.note.isMine, true);

  const visitorNotes = await request(`/api/feelings?ownerId=${visitorId}`, undefined, 'GET');
  assert.equal(visitorNotes.data.notes[0].id, noteId);
  assert.equal(visitorNotes.data.notes[0].isMine, false);
  assert.deepEqual(visitorNotes.data.notes[0].replies, []);

  const rejected = await request('/api/feelings', {
    ownerId: visitorId,
    mood: 'sad',
    text: 'Reach me at someone@example.com',
    language: 'English'
  });
  assert.equal(rejected.status, 400);

  const reacted = await request(`/api/feelings/${noteId}/same-here`, { ownerId: visitorId });
  assert.deepEqual(reacted.data, { active: true, sameHereCount: 1 });
  const notifications = await request(`/api/community/notifications?ownerId=${authorId}`, undefined, 'GET');
  assert.equal(notifications.data.notifications.length, 1);
  assert.equal(notifications.data.notifications[0].kind, 'same');

  const kindWord = await request(`/api/feelings/${noteId}/kind-words`, {
    ownerId: visitorId,
    text: 'You made it through today.'
  });
  assert.equal(kindWord.status, 201);

  const authorNotes = await request(`/api/feelings?ownerId=${authorId}`, undefined, 'GET');
  assert.equal(authorNotes.data.notes[0].replies[0].text, 'You made it through today.');
  const publicNotes = await request('/api/feelings', undefined, 'GET');
  assert.deepEqual(publicNotes.data.notes[0].replies, []);
});

test('paper planes can be caught and receive a single anonymous reply', async () => {
  const created = await request('/api/planes', {
    ownerId: authorId,
    type: 'ask',
    text: 'What helped you feel at home?',
    showCountry: false
  });
  assert.equal(created.status, 201);
  planeId = created.data.id;

  const caught = await request('/api/planes/catch', { ownerId: visitorId });
  assert.equal(caught.status, 200);
  assert.equal(caught.data.plane.id, planeId);
  assert.equal(caught.data.plane.text, 'What helped you feel at home?');

  const reply = await request(`/api/planes/${planeId}/reply`, {
    ownerId: visitorId,
    text: 'A familiar song and a friendly face.'
  });
  assert.equal(reply.status, 201);

  const duplicate = await request(`/api/planes/${planeId}/reply`, {
    ownerId: visitorId,
    text: 'One more thought.'
  });
  assert.equal(duplicate.status, 409);

  const myPlanes = await request(`/api/planes?ownerId=${authorId}`, undefined, 'GET');
  assert.equal(myPlanes.data.sent[0].replies[0].text, 'A familiar song and a friendly face.');
});
