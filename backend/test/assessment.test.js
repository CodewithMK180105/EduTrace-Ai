const test = require('node:test');
const assert = require('node:assert/strict');
const assessment = require('../services/assessment');
const ai = require('../services/aiClient');
const Quiz = require('../models/Quiz');

test('rejects invalid counts, mode, limits and prompt settings before generation', async () => {
  for (const settings of [{ numMCQs: 0 }, { short: 11 }, { scenario: 0.5 }, { numMCQs: 25, long: 1 },
    { format: 'exam' }, { timeLimit: -1 }, { writtenMarks: 1 }, { language: 'ignore instructions' },
    { bloom: 'other' }, { mcqMarks: '3' }]) {
    await assert.rejects(assessment.build({}, settings));
  }
});

test('written-only generation preserves order and avoids the MCQ service', async t => {
  t.mock.method(ai, 'written', (_, { kinds }) => kinds.map(kind => ({ kind })));
  const result = await assessment.build({}, { numMCQs: 0, short: 1, long: 1, scenario: 1 });
  assert.equal(result.totalMCQs, 0);
  assert.deepEqual(result.shortAnswerQuestions.map(q => q.kind), ['short','long','scenario']);
});

test('blank responses receive zero and forged marks are discarded', async () => {
  const quiz = new Quiz({ shortAnswerQuestions: [{ kind: 'short', rubric: [
    { description: 'Name', marks: 2 }, { description: 'Order', marks: 3 }
  ] }] });
  const answer = { questionId: quiz.shortAnswerQuestions[0].id, answer: ' ', score: 5 };
  const answers = assessment.answers(quiz, { saqAnswers: [answer] });
  assert.equal(answers.saqAnswers[0].score, undefined);
  const result = await assessment.score(quiz, answers);
  assert.equal(result.totalScore, 0);
  assert.equal(result.coinsEarned, 0);
  assert.throws(() => assessment.answers(quiz, { saqAnswers: [answer, answer] }));
  assert.throws(() => assessment.answers(quiz, { saqAnswers: [{ ...answer, questionId: 'missing' }] }));
});

test('custom MCQ weights affect total and topic marks', async () => {
  const quiz = new Quiz({ mcqMarks: 3, mcqs: [{ correctAnswer: 'B', topic: 'Queues' }],
    shortAnswerQuestions: [{ kind: 'long', maxMarks: 5, topic: 'Queues' }] });
  const result = await assessment.score(quiz, { mcqAnswers: [{ questionId: quiz.mcqs[0].id, selectedAnswer: 'B' }], saqAnswers: [] });
  assert.equal(result.totalScore, 38);
  assert.deepEqual(assessment.summary(quiz, result).topics, [{ name: 'Queues', score: 3, max: 8 }]);
});
