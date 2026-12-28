const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const ai = require('../services/aiClient');
const personal = require('../controllers/personal');
const classroom = require('../controllers/classroom');
const chat = require('../controllers/chat');
const Video = require('../models/Video');
const ChatSession = require('../models/ChatSession');
const Quiz = require('../models/Quiz');

const id = '1'.repeat(24);
const user = { id: '2'.repeat(24) };
const segment = { startTime: 65, endTime: 75, text: 'A queue uses FIFO.' };
const video = { _id: id, uploadedBy: user.id, title: 'Queues', transcript: { segments: [segment] }, summary: {}, async save() {} };

function response() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; }
  };
}

test('personal summary requires ownership and preserves the frontend fields', async t => {
  const lookup = t.mock.method(Video, 'findOne', () => video);
  t.mock.method(ai, 'answer', async () => ({ text: 'Queue', citation: { evidence: segment.text } }));
  const res = response();
  await personal.generateSummaryAndDoubts({ user, body: { videoId: id } }, res);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { _id: id, uploadedBy: user.id, mode: 'personal' });
  assert.equal(res.body.summary.shortSummary, 'Queue');
  assert.equal(res.body.summary.summaryCitation.evidence, segment.text);
});

test('personal quiz hides answers and instructor quiz starts unpublished', async t => {
  t.mock.method(Video, 'findOne', () => video);
  t.mock.method(ai, 'generateQuiz', async () => [{ correctAnswer: 'B' }]);
  const create = t.mock.method(Quiz, 'create', data => ({ ...data, _id: id }));
  const req = { user, body: { videoId: id }, params: { classroomId: id },
    classroom: { _id: id, quizzes: [], async save() {} } };
  const res = response();
  await personal.generateQuiz(req, res);
  assert.equal(res.body.quiz._id, id);
  assert.equal(res.body.quiz.mcqs, undefined);
  await classroom.generateClassroomQuiz(req, res);
  assert.deepEqual(create.mock.calls.map(c => c.arguments[0].isPublished), [true, false]);
  assert.deepEqual(req.classroom.quizzes, [id]);
});

test('chat rejects unrelated sessions before model invocation', async t => {
  t.mock.method(Video, 'findOne', () => video);
  const lookup = t.mock.method(ChatSession, 'findOne', () => null);
  const answer = t.mock.method(ai, 'answer', () => null);
  const res = response();
  await chat.askQuestion({ user, params: { videoId: id }, body: { sessionId: id, question: 'FIFO?' } }, res);
  assert.equal(res.code, 404);
  assert.deepEqual(lookup.mock.calls[0].arguments[0], { _id: id, videoId: id, userId: user.id });
  assert.equal(answer.mock.callCount(), 0);
});

test('client limits history, formats evidence and sanitizes upstream failures', async t => {
  t.mock.method(require('../models/LearningSource'), 'updateOne', async () => ({}));
  let received;
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    received = { auth: req.headers.authorization, body: JSON.parse(raw) };
    if (req.url === '/ai/sources/index') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ revision: 'a'.repeat(64), count: 1 }));
    }
    if (req.url !== '/ai/chat') {
      res.writeHead(504);
      return res.end('private upstream details');
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ text: 'FIFO', evidence: segment }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  process.env.AI_SERVICE_URL = 'http://127.0.0.1:' + server.address().port;
  process.env.AI_SERVICE_TOKEN = 'fixture';
  const answer = await ai.answer(video, 'Which?', Array(16).fill({ role: 'assistant', mainAnswer: 'Queues' }));
  assert.equal(received.auth, 'Bearer fixture');
  assert.deepEqual(received.body.scope, { sourceId: id, access: 'user:' + user.id });
  assert.equal(received.body.segments, undefined);
  assert.equal(received.body.history.length, 12);
  assert.equal(received.body.history[0].content, 'Queues');
  assert.equal(answer.citation.timestampRange, '00:01:05 - 00:01:15');
  await assert.rejects(ai.answer(video), { status: 504, message: 'AI processing timed out.' });
});
