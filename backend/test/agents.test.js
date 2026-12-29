const test = require('node:test');
const assert = require('node:assert/strict');
const agents = require('../controllers/agents');
const ai = require('../services/aiClient');

function context() {
  const questions = Array.from({ length: 7 }, (_, i) => ({
    id: String(i), kind: 'short', topic: 'Queues', maxMarks: 10,
    question: 'Trace ' + i, expectedAnswer: 'hidden', rubric: ['hidden'],
    sourceTimestamp: { pageNumber: i + 1, transcriptExcerpt: 'FIFO' }
  }));
  const answers = questions.map(q => ({
    questionId: q.id, score: 10 - Number(q.id), answer: 'hidden', uncertain: true, revision: 'AI'
  }));
  return { quiz: { mcqs: [], shortAnswerQuestions: questions, language: 'English' },
    attempt: { saqAnswers: answers }, body: { items: ['hidden'] } };
}

test('revision uses the five weakest saved grades and latest instructor feedback', async t => {
  const req = context();
  req.attempt.saqAnswers[6].review = { by: 'hidden', feedback: 'Trace arrivals' };
  let sent;
  t.mock.method(ai, 'guidance', async (action, data) => {
    sent = data;
    return { cards: data.items.map((_, index) => ({ index, explanation: 'FIFO' })) };
  });
  const result = await agents.guidance('revise')(req, { json: value => value });
  assert.doesNotMatch(JSON.stringify(sent), /hidden|rubric|expectedAnswer/);
  assert.equal(sent.items[0].feedback, 'Trace arrivals');
  assert.equal(result.cards[0].provisional, false);
  assert.equal(result.cards[0].citation.pageNumber, 7);
  assert.deepEqual(result.cards.map(c => c.questionId), ['6', '5', '4', '3', '2']);
});

test('perfect attempt retains challenge material and excludes private answers', async t => {
  const req = context();
  req.attempt.saqAnswers.forEach(a => { a.score = 10; a.uncertain = false; });
  let sent;
  t.mock.method(ai, 'guidance', async (action, data) => {
    sent = data;
    return { index: 0, activity: 'challenge' };
  });
  const result = await agents.guidance('recommend')(req, { json: value => value });
  assert.ok(sent.items.length && sent.items.every(i => i.score === i.maximum));
  assert.doesNotMatch(JSON.stringify(sent), /hidden/);
  assert.equal(result.activity.activity, 'challenge');
});
