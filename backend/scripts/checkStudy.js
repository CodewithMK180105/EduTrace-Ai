// Called only by the offline document suite with its disposable database.
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const ai = require('../services/aiClient');
const Flow = require('../models/StudyWorkflow');
const Quiz = require('../models/Quiz');

module.exports = async function checkStudy({ json, request, payload, peer }) {
  const root = '/personal/workflows';
  const goal = { ...payload, count: 5, difficulty: 'hard',
    steps: ['assess', 'evaluate', 'revise', 'recommend'], requestId: 'hard-' + payload.videoId };
  const { workflow } = await json(root, goal);
  const path = root + '/' + workflow.id;
  const resume = path + '/resume';
  const other = (await json(root, { ...payload, requestId: 'parallel-' + payload.videoId,
    steps: ['summarize'] })).workflow;
  const original = ai.generateQuiz;
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  let first;
  const begin = performance.now();
  try {
    ai.generateQuiz = async (...args) => {
      entered();
      await gate;
      return original(...args);
    };
    first = request(resume, {});
    await Promise.race([started, first.then(() => assert.fail('Worker exited before generation'))]);
    const [duplicate, independent, denied] = await Promise.all([
      request(resume, {}), request(root + '/' + other.id + '/resume', {}), request(resume, {}, peer)
    ]);
    assert.equal(duplicate.status, 409);
    assert.equal(denied.status, 404);
    assert.equal((await independent.json()).workflow.status, 'completed');
    assert.notEqual(duplicate.headers.get('x-study-trace'), independent.headers.get('x-study-trace'));
  } finally {
    ai.generateQuiz = original;
    release();
  }
  const waiting = (await (await first).json()).workflow;
  assert.equal(waiting.status, 'awaiting_submission');
  const quiz = await Quiz.findById(waiting.quizId);
  assert.equal(quiz.difficulty, 'hard');
  assert.equal(quiz.mcqs.length, 5);
  const base = '/quiz/' + quiz.id;
  const { attempt } = await json(base + '/start', {});
  const answers = quiz.mcqs.map((q, index) => ({
    questionId: q.id, selectedAnswer: index ? q.correctAnswer : 'B'
  }));
  const draft = await request(base + '/draft', { attemptId: attempt.attemptId, mcqAnswers: answers }, undefined, 'PUT');
  assert.ok(draft.ok);
  const restored = (await json(base + '/start', {})).attempt;
  assert.equal(restored.attemptId, attempt.attemptId);
  assert.equal(restored.draft.mcqAnswers.length, 5);
  assert.equal((await json(resume, {})).workflow.status, 'awaiting_submission');
  await json(base + '/submit', { attemptId: attempt.attemptId, mcqAnswers: answers });

  // Fail the final step after evaluation and revision have been checkpointed.
  const guidance = ai.guidance;
  const calls = [];
  try {
    ai.guidance = async (action, data) => {
      calls.push(action);
      if (action === 'recommend' && calls.length === 2) throw Error('Fixture interruption');
      return guidance(action, data);
    };
    assert.equal((await request(resume, {})).status, 500);
    const partial = (await json(path)).workflow;
    assert.deepEqual(partial.remaining, ['recommend']);
    assert.equal(partial.outputs.evaluate.totalScore, 80);
    assert.equal(partial.outputs.revise.cards[0].questionId, quiz.mcqs[0].id);
    const done = (await json(resume, {})).workflow;
    assert.equal(done.status, 'completed');
    assert.equal(done.outputs.recommend.activity.questionId, quiz.mcqs[0].id);
    assert.deepEqual(calls, ['revise', 'recommend', 'recommend']);
    assert.ok(!(await Flow.findById(workflow.id)).lease);
  } finally { ai.guidance = guidance; }
  const elapsed = performance.now() - begin;
  const samples = [];
  for (let i = 0; i < 20; i++) {
    const tick = performance.now();
    assert.equal((await json(path)).workflow.status, 'completed');
    samples.push(performance.now() - tick);
  }
  samples.sort((a,b) => a-b);
  console.log('Five hard MCQs, concurrent sessions, draft recovery and targeted retry passed');
  console.log('Fixture flow ' + elapsed.toFixed(1) + ' ms; 20 reads p50 ' +
    samples[9].toFixed(1) + ' ms, p95 ' + samples[18].toFixed(1) + ' ms');
};
