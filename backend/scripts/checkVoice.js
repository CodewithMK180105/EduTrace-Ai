const assert = require('node:assert/strict');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');

module.exports = async function checkVoice({ server, owner, peer, payload, json, request }) {
  const base = '/personal/voice/';
  const input = { ...payload, language: 'English', question: 'How does FIFO work?' };
  const answer = await json(base + 'tutor', input);
  assert.equal(answer.citation.pageNumber, 2);
  function live(user) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket('ws://127.0.0.1:' + server.address().port + '/api/personal/voice/live',
        { origin: 'http://localhost:3000' });
      const events = [];
      ws.on('error', reject);
      ws.on('open', () => ws.send(JSON.stringify({ ...input,
        token: user ? jwt.sign({ id: user.id }, process.env.EDUTRACE_JWT_SECRET) : 'invalid' })));
      ws.on('message', data => events.push(JSON.parse(data)));
      ws.on('close', () => resolve(events));
    });
  }
  const stream = await live(owner);
  assert.ok(stream[0].preview);
  assert.equal(stream.at(-1).result.citation.pageNumber, 2);
  assert.ok((await live(peer))[0].error);
  assert.ok((await live(null))[0].error);

  const goal = { ...payload, count: 3, difficulty: 'medium', language: 'English' };
  let { session } = await json(base + 'start', goal);
  assert.ok(Date.parse(session.expiresAt) - Date.now() <= 3600000);
  assert.equal((await request(base + 'start', { ...goal, count: 99 })).status, 400);
  assert.equal((await request(base + 'history', payload, peer)).status, 400);
  assert.equal((await json(base + 'history', { videoId: payload.videoId })).sessions.length, 0);
  const id = session.id;
  for (let i = 0; i < 3; i++) {
    assert.ok(session.question);
    assert.doesNotMatch(JSON.stringify(session), /expectedAnswer|rubric|correctAnswer/);
    const data = { ...payload, id, version: session.version, answer: 'FIFO', score: 5 };
    if (!i) {
      const pair = await Promise.all([request(base + 'answer', data), request(base + 'answer', data)]);
      assert.deepEqual(pair.map(r => r.status).sort(), [200,409]);
    } else await json(base + 'answer', data);
    session = (await json(base + 'history', payload)).sessions[0];
    assert.equal(session.turns.length, i+1);
    assert.equal(session.turns[i].citation.pageNumber, 2);
    assert.equal((await request(base + 'answer', data)).status, 409);
    if (!session.complete) session = (await json(base + 'next', { ...payload, id, version: session.version })).session;
  }
  assert.equal(session.score, 50);
  assert.equal(new Set(session.turns.map(t => t.question)).size, 3);
  const cards = async () => (await json('/personal/learning')).flashcards.filter(c=>c.id.startsWith(id + ':'));
  assert.equal((await cards()).length, 3);
  await json(base + 'remove', { ...payload, id });
  assert.equal((await cards()).length, 0);
  assert.equal((await json(base + 'history', payload)).sessions.length, 0);
  const expiring = (await json(base + 'start', { ...goal, keep: true })).session;
  assert.ok(Date.parse(expiring.expiresAt) - Date.now() > 29 * 86400000);
  await require('../models/Viva').updateOne({ _id: expiring.id }, { expiresAt: new Date(0) });
  assert.equal((await json(base + 'history', payload)).sessions.length, 0);
  console.log('Voice socket, authentication, scoped tutor, viva concurrency, recovery, scoring and removal passed');
};
