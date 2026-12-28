const Attempt = require('../models/QuizAttempt');
const Quiz = require('../models/Quiz');
const { summary } = require('../services/assessment');
const { reward } = require('./quiz');

exports.list = async (req, res) => {
  const attempts = await Attempt.find({ classroomId: req.classroom._id, status: 'completed',
    'saqAnswers.0': { $exists: true } }).populate('quizId').populate('studentId', 'name').sort('-completedAt');
  const rows = [];
  for (const attempt of attempts) {
    const quiz = attempt.quizId;
    if (!quiz || String(quiz.classroomId) !== req.classroom.id) continue;
    for (const a of attempt.saqAnswers) {
      const q = quiz.shortAnswerQuestions.id(a.questionId);
      if (!q) continue;
      rows.push({ attemptId: attempt.id, version: attempt.gradeVersion, student: attempt.studentId?.name,
        title: quiz.title, question: q, answer: a, pending: !!a.uncertain && !a.review?.at });
    }
  }
  const reviewed = rows.filter(r => r.answer.review?.at);
  const error = reviewed.reduce((sum, { answer, question }) =>
    sum + Math.abs(answer.aiScore - answer.review.score) / question.maxMarks, 0);
  res.json({ rows: rows.sort((a,b) => Number(b.pending) - Number(a.pending)),
    compared: reviewed.length, meanAbsoluteErrorPercent: reviewed.length ? 100 * error / reviewed.length : null });
};

exports.update = async (req, res) => {
  const { score, feedback, version } = req.body;
  const attempt = await Attempt.findOne({ _id: req.params.attemptId, classroomId: req.classroom._id, status: 'completed' });
  const quiz = attempt && await Quiz.findOne({ _id: attempt.quizId, classroomId: req.classroom._id });
  const q = quiz?.shortAnswerQuestions.id(req.params.questionId);
  const a = attempt?.saqAnswers.find(x => String(x.questionId) === req.params.questionId);
  if (!q || !a) return res.sendStatus(404);
  if (!Number.isInteger(version) || version !== attempt.gradeVersion) return res.sendStatus(409);
  if (typeof score !== 'number' || !Number.isInteger(score * 2) || score < 0 || score > q.maxMarks ||
    typeof feedback !== 'string' || !feedback.trim() || feedback.length > 1200) return res.sendStatus(400);
  a.score = score;
  a.review = { score, feedback: feedback.trim(), by: req.user.id, at: new Date() };
  const saved = await Attempt.findOneAndUpdate({ _id: attempt._id, gradeVersion: version }, {
    $set: { saqAnswers: attempt.saqAnswers, totalScore: summary(quiz, attempt).percentage },
    $inc: { gradeVersion: 1 }
  }, { returnDocument: 'after' });
  if (!saved) return res.sendStatus(409);
  await reward(saved);
  res.json({ success: true, totalScore: saved.totalScore });
};
