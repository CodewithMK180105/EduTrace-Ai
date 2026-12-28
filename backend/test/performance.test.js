const assert = require('node:assert/strict');
const { test } = require('node:test');
const http = require('node:http');
const { once } = require('node:events');
const cache = require('../services/cache');
const ai = require('../services/aiClient');

test('concurrent requests coalesce, refresh bypasses hits and errors are not cached', async () => {
  let count = 0;
  const load = async () => ++count;
  const key = 'edu:v1:test:summary:1';
  assert.deepEqual(await Promise.all([cache.remember(key, load), cache.remember(key, load)]), [1, 1]);
  assert.equal(await cache.remember(key, load), 1);
  assert.equal(await cache.remember(key, load, true), 2);
  await cache.clearSource('test');
  await assert.rejects(cache.remember(key, () => { throw Error('failure'); }));
  assert.equal(await cache.remember(key, load), 3);
});

test('missing vector reference recovers once, without a transcript on chat requests', async t => {
  const calls = [];
  const evidence = { text: 'Local material', startTime: 0, endTime: 5 };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    calls.push({ url: req.url, body });
    res.setHeader('content-type', 'application/json');
    if (calls.length === 1) { res.writeHead(409); return res.end('{}'); }
    if (req.url === '/ai/sources/index') return res.end(JSON.stringify({ revision: 'a'.repeat(64), count: 1 }));
    return res.end(JSON.stringify({ text: 'Answer', evidence }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:' + server.address().port;
  process.env.AI_SERVICE_TOKEN = 'fixture';
  const video = { _id: '2'.repeat(24), uploadedBy: '1'.repeat(24), indexRef: { revision: 'b'.repeat(64), count: 1 } };
  const full = { ...video, transcript: { segments: [evidence] } };
  await ai.answer(video, 'Example?', [], { loadSource: async () => full });
  assert.deepEqual(calls.map(c => c.url), ['/ai/chat', '/ai/sources/index', '/ai/chat']);
  assert.ok(!calls[0].body.segments && !calls[2].body.segments);
  assert.equal(calls[2].body.reference.revision, 'a'.repeat(64));
  await ai.answer(full);
  await ai.answer(full);
  assert.equal(calls.length, 4);
  await ai.answer({ ...full, selectionKey: 'c'.repeat(64) });
  await ai.answer({ ...full, uploadedBy: 'd'.repeat(24) });
  assert.equal(calls.length, 6);
});

test('failed vector lookup uses only selected text and propagates streamed quota errors', async t => {
  const calls = [];
  const evidence = { text: 'Redis stores data in memory', startTime: 20, endTime: 30 };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push(JSON.parse(raw));
    if (req.url.startsWith('/ai/chat/passages')) {
      return res.end(JSON.stringify({ result: { text: 'A cache', evidence } }) + '\n');
    }
    if (calls.length > 2) return res.end('{"error":"Model unavailable","status":429}\n');
    res.writeHead(503, { 'X-Retrieval-Failed': '1' });
    res.end('{}');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:' + server.address().port;
  process.env.AI_SERVICE_TOKEN = 'fixture';
  const selected = { _id: '4'.repeat(24), uploadedBy: '3'.repeat(24), selectionKey: 'c'.repeat(64),
    indexRef: { revision: 'b'.repeat(64), count: 1 }, transcript: { segments: [evidence] } };
  const options = { onPreview() {}, loadSource: () => assert.fail('selection widened') };
  const result = await ai.answer(selected, 'What is Redis?', [], options);
  assert.equal(result.evidence.startTime, 20);
  assert.deepEqual(calls[1].segments, [evidence]);
  await assert.rejects(ai.answer(selected, 'Explain', [], options), { status: 429 });
  assert.equal(calls.length, 3);
});
