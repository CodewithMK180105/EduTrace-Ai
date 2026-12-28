const assert = require('node:assert/strict');
const PDFDocument = require('pdfkit');
const jwt = require('jsonwebtoken');
const Video = require('../models/Video');
const Source = require('../models/LearningSource');
const Quiz = require('../models/Quiz');
const Chat = require('../models/ChatSession');

function pdf(blank = false) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const parts = [];
    doc.on('data', data => parts.push(data));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
    if (!blank) {
      doc.text('Chapter 1 Sorting').text('The orange example is about sorting.');
      doc.addPage().text('Chapter 2 Queues').text('FIFO removes the first arrival first. A queue uses FIFO.');
    }
    doc.end();
  });
}

module.exports = async (server, owner, peer) => {
  async function request(path, body, user = owner, method = body ? 'POST' : 'GET') {
    const file = Buffer.isBuffer(body);
    return fetch('http://127.0.0.1:' + server.address().port + path, {
      method, body: file ? body : JSON.stringify(body),
      headers: { 'Content-Type': file ? 'application/pdf' : 'application/json',
        Authorization: 'Bearer ' + jwt.sign({ id: user.id }, process.env.EDUTRACE_JWT_SECRET) }
    });
  }
  async function json(path, data) {
    const res = await request(path, data);
    const result = await res.json();
    assert.ok(res.ok, path + ': ' + result.message);
    return result;
  }
  const blank = await request('/personal/pdf', await pdf(true));
  assert.equal(blank.status, 422);
  assert.match((await blank.json()).message, /OCR/);
  const raw = await pdf();
  const { source } = await json('/personal/pdf?title=Notes', raw);
  const id = source._id;
  async function checkCache(expected) {
    if (!process.env.EDUTRACE_TEST_REDIS_URL) return;
    const Redis = require('ioredis');
    const client = new Redis(process.env.EDUTRACE_TEST_REDIS_URL);
    try {
      let found = false;
      for await (const keys of client.scanStream({ match: 'edu:v1:' + id + ':*' })) {
        if (keys.length) found = true;
      }
      assert.equal(found, expected);
    } finally { client.disconnect(); }
  }
  const details = '/personal/video/' + id;
  const file = '/personal/pdf/' + id + '/file';
  assert.equal((await request(file, undefined, peer)).status, 404);
  assert.deepEqual(Buffer.from(await (await request(file)).arrayBuffer()), raw);
  for (let n = 0; n < 100; n++) {
    const record = await Video.findById(id).select('indexState').lean();
    if (record.indexState === 'ready') break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  const { video } = await json(details);
  assert.equal(video.indexState, 'ready');
  assert.ok(video.indexRef.revision);
  assert.equal(video.fileStorage, 'private');
  assert.equal((await Video.findById(id).select('+pdfFile')).pdfFile, undefined);
  console.log('Background index ready before first chat and PDF stored outside MongoDB');
  assert.equal(video.pdfFile, undefined);
  assert.equal(video.chapters.length, 2);
  assert.equal(video.pageCount, 2);
  console.log('PDF parsing, OCR notice, chapters and private file access passed');
  const selection = { pages: [2] };
  const payload = { videoId: id, selection };
  const { summary } = await json('/personal/generate-summary', payload);
  assert.equal(summary.summaryCitation.pageNumber, 2);
  assert.ok(!summary.summaryCitation.evidence.includes('orange'));
  const question = 'What rule does a queue use?';
  const chat = '/chat/' + id;
  const { sessionId, response } = await json(chat, { question, selection });
  await checkCache(true);
  assert.equal(response.evidence[0].pageNumber, 2);
  assert.equal((await request(chat, { sessionId, question, selection: { pages: [1] } })).status, 404);
  assert.equal((await json(chat + '/history')).sessions.length, 0);
  assert.equal((await json(chat + '/history', { selection })).sessions.length, 1);
  const { quiz } = await json('/personal/generate-quiz', { ...payload, numMCQs: 1 });
  assert.equal((await Quiz.findById(quiz._id)).mcqs[0].sourceTimestamp.pageNumber, 2);
  const highlighted = await json('/personal/generate-summary', {
    videoId: id, selection: { pages: [2], passage: 'A queue uses FIFO.' }
  });
  assert.equal(highlighted.summary.summaryCitation.evidence, 'A queue uses FIFO.');
  console.log('PDF summary, chat isolation, quiz citations and passage selection passed');
  const deleted = await request(details, undefined, owner, 'DELETE');
  assert.equal(deleted.status, 200);
  await checkCache(false);
  assert.equal(await Video.findById(id), null);
  assert.equal(await Source.findById(id), null);
  assert.equal(await Quiz.findById(quiz._id), null);
  assert.equal(await Chat.findById(sessionId), null);
  console.log('File, metadata, quiz and session cleanup passed');
};
