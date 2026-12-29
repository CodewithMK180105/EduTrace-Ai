const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Attempt = require('../models/QuizAttempt');
const User = require('../models/User');
const Video = require('../models/Video');

module.exports = async (base, owner, peer, room, video) => {
  const classroom = '/classroom/' + room.id;
  async function call(path, user, body, method = body ? 'POST' : 'GET', expected = 200) {
    const response = await fetch(base + path, {
      method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json',
        Authorization: 'Bearer ' + jwt.sign({ id: user.id }, process.env.EDUTRACE_JWT_SECRET) }
    });
    assert.equal(response.status, expected, path + ' returned ' + response.status);
    if (response.ok) return response.json();
  }
  await User.updateOne({ _id: owner.id }, { role: 'instructor' });
  await Video.updateOne({ _id: video.id }, { 'transcript.segments': [
    { text: 'Sorting', startTime: 0, endTime: 5 },
    { text: 'A queue uses FIFO.', startTime: 10, endTime: 20 }
  ] });
  const { quiz } = await call(classroom + '/generate-quiz', owner, {
    videoId: video.id, selection: { start: 10, end: 20 }, numMCQs: 1, short: 1,
    timeLimit: 1, format: 'exam'
  });
  assert.equal(quiz.shortAnswerQuestions[0].sourceTimestamp.startTime, 10);
  const path = '/quiz/' + quiz._id;
  await call(path + '/start', peer, {}, 'POST', 404);
  await call(classroom + '/quiz/' + quiz._id + '/publish', owner, {}, 'PUT');
  const [first, second] = await Promise.all([1,2].map(() => call(path + '/start', peer, {})));
  const { attemptId, quiz: safe } = first.attempt;
  assert.equal(attemptId, second.attempt.attemptId);
  assert.doesNotMatch(JSON.stringify(safe), /correctAnswer|sourceTimestamp|rubric|expectedAnswer/);
  const questionId = safe.shortAnswerQuestions[0]._id;
  const draft = { attemptId, saqAnswers: [{ questionId, answer: 'FIFO' }] };
  await call(path + '/draft', peer, draft, 'PUT');
  assert.equal((await call(path + '/start', peer, {})).attempt.draft.saqAnswers[0].answer, 'FIFO');
  await Attempt.updateOne({ _id: attemptId }, { startedAt: new Date(Date.now() - 65000) });
  await call(path + '/draft', peer, draft, 'PUT', 409);
  const late = { attemptId, mcqAnswers: [{ questionId: safe.mcqs[0]._id, selectedAnswer: 'A' }] };
  const submissions = await Promise.allSettled([1,2].map(() => call(path + '/submit', peer, late)));
  assert.equal(submissions.filter(s => s.status === 'fulfilled').length, 1);
  assert.match(submissions.find(s => s.status === 'rejected').reason.message, /returned 40[49]/);
  const pending = await call('/quiz/history', peer);
  assert.equal(pending.attempts.length, 1);
  assert.equal(pending.attempts[0].provisional, true);
  assert.equal(pending.attempts[0].classroom, room.name);
  const before = await User.findById(peer.id);
  assert.equal(before.quizzesTaken, 1);
  assert.equal(before.averageScore, 42);
  await call(classroom + '/reviews', peer, undefined, 'GET', 403);
  const { rows } = await call(classroom + '/reviews', owner);
  assert.equal(rows[0].pending, true);
  assert.equal(rows[0].answer.answer, 'FIFO');
  const edit = classroom + '/reviews/' + attemptId + '/' + questionId;
  const decision = { score: 2, feedback: 'Names FIFO but does not explain the order.', version: 1 };
  await call(edit, owner, { ...decision, score: 6 }, 'PUT', 400);
  await call(edit, owner, decision, 'PUT');
  await call(edit, owner, decision, 'PUT', 409);
  const queue = await call(classroom + '/reviews', owner);
  assert.equal(queue.rows[0].pending, false);
  assert.equal(queue.meanAbsoluteErrorPercent, 10);
  const { results } = await call(path + '/results/' + attemptId, peer);
  assert.equal(results.totalScore, 33);
  assert.equal(results.written[0].review.feedback, decision.feedback);
  await call(classroom + '/analytics', peer, undefined, 'GET', 403);
  const { analytics } = await call(classroom + '/analytics', owner);
  assert.equal(analytics.averageClassScore, 33);
  assert.equal(analytics.completionRate, 100);
  assert.equal(analytics.studentPerformance[0].average, 33);
  assert.equal(analytics.assessments[0].count, 1);
  const updated = await call('/quiz/history', peer);
  assert.equal(updated.attempts[0].totalScore, 33);
  assert.equal(updated.attempts[0].provisional, false);
  const after = await User.findById(peer.id);
  assert.equal(after.averageScore, 33);
  assert.equal(after.quizzesTaken, 1);
  assert.equal(after.coins, before.coins);
  await require('../models/Classroom').updateOne({ _id: room.id }, { $pull: { students: peer._id } });
  assert.deepEqual((await call('/quiz/history', peer)).attempts, []);
  console.log('Result history reflects grading and enrollment changes');
  console.log('Timed video selection, concurrent attempts, review permissions, override and reward reconciliation passed');
};
