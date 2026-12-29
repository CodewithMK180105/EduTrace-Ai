const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Classroom = require('../models/Classroom');
const Quiz = require('../models/Quiz');
const Attempt = require('../models/QuizAttempt');

const student = '1'.repeat(24);
const teacher = '2'.repeat(24);
const outsider = '3'.repeat(24);
const classroomId = '4'.repeat(24);
const quizId = '5'.repeat(24);
const attemptId = '6'.repeat(24);
const classroomPath = '/classroom/' + classroomId;
const quizPath = '/quiz/' + quizId;
let server;

before(async () => {
  process.env.EDUTRACE_JWT_SECRET = 'local-test-only';
  const app = express();
  app.use(express.json());
  app.use('/classroom', require('../routes/classroom'));
  app.use('/quiz', require('../routes/quiz'));
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
});
after(() => server.close());

async function request(path, id, body) {
  const token = jwt.sign({ id }, process.env.EDUTRACE_JWT_SECRET);
  return fetch('http://127.0.0.1:' + server.address().port + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

function fixtures(t, quiz = {}) {
  t.mock.method(User, 'findById', id => ({
    select: () => ({ id, role: id === student ? 'student' : 'instructor' })
  }));
  t.mock.method(Classroom, 'findById', () => ({
    _id: classroomId, instructorId: teacher, students: [student],
    populate() {}, toObject() { return { students: this.students }; }
  }));
  t.mock.method(Classroom, 'exists', filter =>
    filter._id.toString() === classroomId && filter.students === student);
  t.mock.method(Quiz, 'findById', () => new Quiz({
    _id: quizId, createdBy: student, isPublished: true,
    mcqs: [{ correctAnswer: 'B', explanation: 'private' }],
    shortAnswerQuestions: [{ expectedAnswer: 'private', keywords: ['private'] }],
    ...quiz
  }));
}

test('only the instructor who owns a class can manage it', async t => {
  fixtures(t);
  const emptyQuery = () => ({
    select() { return this; }, sort() { return this; }, async lean() { return []; }
  });
  for (const model of [User, Quiz, Attempt]) t.mock.method(model, 'find', emptyQuery);
  const response = await request(classroomPath + '/analytics', teacher);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).analytics.averageClassScore, null);
  assert.equal((await request(classroomPath + '/analytics', outsider)).status, 404);
  assert.equal((await request(classroomPath + '/analytics', student)).status, 403);
});

test('class detail requires membership and hides the roster from students', async t => {
  fixtures(t);
  assert.equal((await request(classroomPath, outsider)).status, 404);
  const result = await (await request(classroomPath, student)).json();
  assert.equal(result.classroom.students, undefined);
});

test('unpublished quizzes cannot be started', async t => {
  fixtures(t, { isPublished: false });
  assert.equal((await request(quizPath + '/start', student, {})).status, 404);
});

test('personal quizzes are private', async t => {
  fixtures(t);
  assert.equal((await request(quizPath + '/start', outsider, {})).status, 404);
});

test('enrolled students can resume a classroom quiz without answer keys', async t => {
  fixtures(t, { classroomId });
  t.mock.method(Attempt, 'findOne', q => q.status === 'in-progress' ? { _id: attemptId } : null);
  assert.equal((await request(quizPath + '/start', outsider, {})).status, 404);
  const result = await (await request(quizPath + '/start', student, {})).json();
  assert.equal(result.attempt.attemptId, attemptId);
  assert.doesNotMatch(JSON.stringify(result), /correctAnswer|explanation|expectedAnswer|keywords/);
});

test('submissions and reports require the matching student, quiz and attempt state', async t => {
  fixtures(t);
  const lookup = t.mock.method(Attempt, 'findOne', () => null);
  for (const action of ['submit', 'results', 'download', 'report-pdf']) {
    const submit = action === 'submit';
    const path = quizPath + '/' + action + (submit ? '' : '/' + attemptId);
    const response = await request(path, student, submit || action === 'report-pdf' ? { attemptId } : undefined);
    assert.equal(response.status, 404);
    assert.deepEqual(lookup.mock.calls.at(-1).arguments[0], {
      _id: attemptId, quizId, studentId: student, status: submit ? 'in-progress' : 'completed'
    });
  }
});

test('expired sessions return 401 without a lookup and database failures return 503', async t => {
  const lookup = t.mock.method(User, 'findById', () => { throw new Error('unavailable'); });
  const expired = jwt.sign({ id: student }, process.env.EDUTRACE_JWT_SECRET, { expiresIn: -10 });
  const response = await fetch('http://127.0.0.1:' + server.address().port + classroomPath, {
    headers: { Authorization: 'Bearer ' + expired }
  });
  assert.equal(response.status, 401);
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal((await request(classroomPath, student)).status, 503);
  assert.equal(lookup.mock.callCount(), 1);
});
