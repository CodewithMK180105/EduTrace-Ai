const assert = require('node:assert/strict');
const ai = require('../services/aiClient');
const Quiz = require('../models/Quiz');
const express = require('express');
const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const User = require('../models/User');
const Video = require('../models/Video');
const Attempt = require('../models/QuizAttempt');
const Chat = require('../models/ChatSession');

// Only persistence is simulated in this isolated process. No database connection is opened.
function memoryModel(Model) {
  let record;
  Model.prototype.save = async function () {
    await this.validate();
    record = this;
    return this;
  };
  Model.findOneAndUpdate = async (filter, update) => {
    if (update.$setOnInsert) return Model.create({ ...filter, ...update.$setOnInsert });
    const match = Model.findOne(filter);
    return match && Object.assign(match, update.$set).save();
  };
  Model.updateOne = async () => ({ matchedCount: 1 });
  Model.create = data => new Model(data).save();
  Model.findById = id => {
    const match = record && record.id === String(id) ? record : null;
    return { then: resolve => resolve(match), lean: () => match, select: () => match };
  };
  Model.findOne = filter => record &&
    Object.entries(filter).every(([key, value]) => String(record[key]) === String(value)) ? record : null;
  return () => record;
}

async function run() {
  assert.equal((await ai.health()).ok, true);
  const currentQuiz = memoryModel(Quiz);
  require('../models/LearningSource').updateOne = async () => ({});
  [User, Video, Attempt, Chat].forEach(memoryModel);
  process.env.EDUTRACE_JWT_SECRET = crypto.randomBytes(32).toString('hex');
  const student = await User.create({ name: 'Fixture', email: 'fixture@example.org', password: 'fixture-password' });
  const token = jwt.sign({ id: student.id }, process.env.EDUTRACE_JWT_SECRET);
  const app = express();
  app.use(express.json());
  for (const name of ['personal', 'chat', 'quiz']) app.use('/' + name, require('../routes/' + name));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  async function call(path, body) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
    });
    const data = await response.json();
    assert.equal(response.status, 200, path + ' returned ' + response.status + ': ' + data.message);
    return data;
  }
  try {
    const { video } = await call('/personal/video', {
      youtubeUrl: 'https://www.youtube.com/watch?v=fixture0001',
      transcript: { videoId: 'fixture0001', title: 'Data structures', segments: [
        { startTime: 15, endTime: 25, text: 'A queue uses FIFO. The first item added is the first removed.' },
        { startTime: 25, endTime: 35, text: 'A stack uses LIFO. The last item added is the first removed.' }
      ] }
    });
    assert.equal(video.transcript.segments.length, 2);
    console.log('Health and transcript normalization passed');
    const videoId = video._id;
    const { summary } = await call('/personal/generate-summary', { videoId });
    assert.ok(summary.summaryCitation.evidence);
    assert.ok(summary.keyTopics.length && summary.takeaways.length);
    console.log('Structured summary passed');
    const chat = await call('/chat/' + videoId, { question: 'Which item is removed first from a queue?' });
    assert.ok(chat.response.evidence.length && chat.response.mainAnswer);
    const followup = await call('/chat/' + videoId, { sessionId: chat.sessionId, question: 'How about a stack?' });
    assert.equal(followup.sessionId, chat.sessionId);
    assert.ok(followup.response.mainAnswer);
    console.log('Multi-turn chat passed');
    const streamed = await fetch('http://127.0.0.1:' + server.address().port + '/chat/' + videoId, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
        Accept: 'application/x-ndjson' },
      body: JSON.stringify({ question: 'Explain the FIFO queue in detail.', sessionId: chat.sessionId })
    });
    const events = (await streamed.text()).trim().split('\n').map(line => JSON.parse(line));
    assert.ok(events[0].preview);
    assert.equal(events.at(-1).sessionId, chat.sessionId);
    assert.ok(events.at(-1).response.evidence.length);
    console.log('Chat stream delivered previews and validated evidence');
    const { quiz } = await call('/personal/generate-quiz', { videoId, numMCQs: 1, difficulty: 'easy' });
    const base = '/quiz/' + quiz._id;
    const { attempt } = await call(base + '/start', {});
    const [q] = attempt.quiz.mcqs;
    assert.equal(q.correctAnswer, undefined);
    assert.ok(video.transcript.segments.some(s => s.text === q.sourceTimestamp.transcriptExcerpt));
    const selectedAnswer = currentQuiz().mcqs[0].correctAnswer;
    assert.ok(q.options.some(o => o.label === selectedAnswer));
    const { result } = await call(base + '/submit', {
      attemptId: attempt.attemptId, mcqAnswers: [{ questionId: q._id, selectedAnswer }]
    });
    assert.equal(result.totalScore, 100);
    assert.equal(result.coinsEarned, 3);
    const { results } = await call(base + '/results/' + attempt.attemptId);
    assert.equal(results.totalScore, 100);
    console.log('Quiz, grading, rewards and results passed');
    const selection = { start: 15, end: 25 };
    const selected = { videoId, selection };
    const scopedSummary = await call('/personal/generate-summary', selected);
    assert.equal(scopedSummary.summary.summaryCitation.evidence, video.transcript.segments[0].text);
    const scopedChat = await call('/chat/' + videoId, { selection, question: 'What is FIFO?' });
    assert.equal(scopedChat.response.evidence[0].timestamp.startTime, 15);
    const scopedQuiz = await call('/personal/generate-quiz', { ...selected, numMCQs: 1 });
    const started = await call('/quiz/' + scopedQuiz.quiz._id + '/start', {});
    assert.equal(started.attempt.quiz.mcqs[0].sourceTimestamp.endTime, 25);
    console.log('Restricted video summary, chat and quiz citations passed');
  } finally {
    server.close();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
