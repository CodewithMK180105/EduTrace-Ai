const Classroom = require('../models/Classroom');
const User = require('../models/User');
const Attempt = require('../models/QuizAttempt');
const Video = require('../models/Video');
const Viva = require('../models/Viva');
const { Schedule, Practice } = require('../models/Learning');
const mastery = require('../services/mastery');
const ai = require('../services/aiClient');
const { SelectionError } = require('../services/selection');

async function history(owner, now) {
  const rooms = await Classroom.find({ students: owner }).distinct('_id');
  const attempts = await Attempt.find({ studentId: owner, status: 'completed' })
    .select('completedAt mcqAnswers.questionId mcqAnswers.isCorrect saqAnswers.questionId saqAnswers.score saqAnswers.uncertain saqAnswers.review.at')
    .populate({ path: 'quizId', match: { isPublished: true, $or: [
      { classroomId: null, createdBy: owner, mode: { $ne: 'college' } }, { classroomId: { $in: rooms } }
    ] }, select: 'title videoId classroomId language mcqs shortAnswerQuestions._id shortAnswerQuestions.topic shortAnswerQuestions.question shortAnswerQuestions.sourceTimestamp shortAnswerQuestions.maxMarks' }).lean();
  const rows = [];
  for (const attempt of attempts) {
    const quiz = attempt.quizId;
    if (!quiz || !attempt.completedAt) continue;
    const base = { event: String(attempt._id), at: attempt.completedAt, videoId: quiz.videoId,
      classroomId: quiz.classroomId, title: quiz.title, language: quiz.language,
      report: '/results/' + quiz._id + '?attemptId=' + attempt._id };
    for (const q of quiz.mcqs) {
      const a = attempt.mcqAnswers.find(item => String(item.questionId) === String(q._id));
      const correct = q.options.find(o => o.label === q.correctAnswer)?.text;
      rows.push({ ...base, id: base.event + ':' + q._id, topic: q.topic, front: q.question,
        options: q.options.map(o => o.label + ". " + o.text),
        back: [correct, q.explanation].filter(Boolean).join(' — ') || q.sourceTimestamp?.transcriptExcerpt,
        citation: q.sourceTimestamp, score: a?.isCorrect ? 100 : 0 });
    }
    for (const q of quiz.shortAnswerQuestions) {
      const a = attempt.saqAnswers.find(item => String(item.questionId) === String(q._id));
      if (quiz.classroomId && a?.uncertain && !a.review?.at) continue;
      rows.push({ ...base, id: base.event + ':' + q._id, topic: q.topic, front: q.question,
        back: q.sourceTimestamp?.transcriptExcerpt, citation: q.sourceTimestamp,
        score: 100 * (a?.score || 0) / (q.maxMarks || 5) });
    }
  }
  const sessions = await Viva.find({ owner, expiresAt: { $gt: now },
    $expr: { $eq: [{ $size: '$turns' }, '$count'] } }).select('-current').lean();
  const videos = await Video.find({ _id: { $in: sessions.map(s => s.videoId) }, uploadedBy: owner,
    mode: 'personal' }).select('title').lean();
  const titles = new Map(videos.map(v => [String(v._id), v.title]));
  for (const session of sessions) {
    const title = titles.get(String(session.videoId));
    if (!title) continue;
    session.turns.forEach((turn, i) => rows.push({
      id: session._id + ':' + i, event: String(session._id), at: session.updatedAt,
      videoId: session.videoId, vivaId: session._id, expiresAt: session.expiresAt,
      title, language: session.language, front: turn.question, topic: turn.topic,
      back: turn.citation?.transcriptExcerpt, citation: turn.citation, score: turn.score * 20
    }));
  }
  return rows;
}

async function load(owner, zone = 'UTC') {
  const now = new Date();
  if (typeof zone !== 'string' || zone.length > 80) throw new SelectionError('Invalid time zone.');
  try { new Intl.DateTimeFormat('en', { timeZone: zone }); }
  catch { throw new SelectionError('Invalid time zone.'); }
  const [rows, schedules, checks, user] = await Promise.all([
    history(owner, now), Schedule.find({ owner }).lean(),
    Practice.find({ owner, completedAt: { $ne: null } }).select('topic card correct completedAt').lean(),
    User.findById(owner).select('dailyGoal').lean()
  ]);
  const profile = mastery.profile({ rows, schedules, checks, goal: user.dailyGoal || 5, zone, now });
  return { ...profile, now };
}

function route(handler) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (req.user.role !== 'student') return res.sendStatus(403);
    try { return await handler(req, res, req.user.id, req.body || {}); }
    catch (error) {
      if (error.code === 11000) return res.status(409).json({ message: 'Progress changed. Refresh and retry.' });
      return ai.fail(res, error);
    }
  };
}

exports.profile = route(async (req, res, owner) => {
  const { cards, queue, now, ...profile } = await load(owner, req.query.zone);
  const due = queue.filter(c => c.due <= now);
  const flashcards = due.map(({ id, front, back, options, topicId, citation, videoId, classroomId, report, version }) =>
    ({ id, front, back, options, topicId, citation, videoId, classroomId, report, version }));
  res.json({ ...profile, flashcards, nextDue: queue[due.length]?.due });
});

exports.goal = route(async (req, res, owner, { goal }) => {
  if (!Number.isInteger(goal) || goal < 1 || goal > 100) throw new SelectionError('Choose a goal from 1 to 100.');
  await User.updateOne({ _id: owner }, { $set: { dailyGoal: goal } });
  res.json({ goal });
});

function origin(card) {
  return { videoId: card.videoId, vivaId: card.vivaId, expiresAt: card.expiresAt || null };
}

exports.review = route(async (req, res, owner, { id, version, recalled }) => {
  const { cards, now } = await load(owner);
  const card = cards.get(id);
  if (!card) return res.sendStatus(404);
  if (typeof recalled !== 'boolean') throw new SelectionError('Choose a recall rating.');
  if (card.due > now || version !== card.version) return res.status(409).json({ message: 'Card already scheduled.' });
  await Schedule.init();
  const next = mastery.schedule(card.stage, recalled, now);
  const saved = await Schedule.findOneAndUpdate({ owner, card: id, version },
    { $set: { ...origin(card), ...next }, $inc: { version: 1 },
      $push: { reviews: { $each: [now], $slice: -100 } } },
    { upsert: version === 0, returnDocument: 'after' });
  if (!saved) return res.sendStatus(409);
  res.json(next);
});

function present(item) {
  const { question, options } = item.prompt;
  return { id: item.id, topic: item.topic, difficulty: item.difficulty, question, options };
}

exports.start = route(async (req, res, owner, { topic }) => {
  const profile = await load(owner);
  const target = profile.topics.find(t => t.id === topic);
  const card = profile.cards.get(target?.focus);
  if (!card) return res.sendStatus(404);
  await Practice.init();
  const key = { owner, topic, completedAt: null };
  const existing = await Practice.findOne(key);
  if (existing) {
    if (existing.expiresAt > profile.now && profile.cards.has(existing.card) &&
        existing.difficulty === target.difficulty) return res.json(present(existing));
    await Practice.deleteOne({ ...key, _id: existing._id });
  }
  const { pageNumber, startTime, endTime, transcriptExcerpt } = card.citation;
  const [prompt] = await ai.generateQuiz({ title: card.title, transcript: { segments: [
    { text: transcriptExcerpt, pageNumber, startTime, endTime }
  ] } }, 1, target.difficulty, { language: card.language || 'English', focus: target.name.slice(0,200),
    previousQuestion: card.front.slice(0,2000), bloom: target.difficulty === 'hard' ? 'analyze' : 'understand' });
  const fresh = await load(owner);
  if (!fresh.cards.has(card.id)) return res.sendStatus(404);
  const expiresAt = new Date(Math.min(Date.now() + 3600000, card.expiresAt?.getTime() || Infinity));
  const item = await Practice.findOneAndUpdate(key, { $setOnInsert: { ...origin(card), expiresAt,
    card: card.id, difficulty: target.difficulty, prompt } }, { upsert: true, returnDocument: 'after' });
  res.json(present(item));
});

exports.answer = route(async (req, res, owner, { id, answer }) => {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id) || !['A','B','C','D'].includes(answer)) {
    throw new SelectionError('Choose an answer.');
  }
  const { cards, now } = await load(owner);
  const filter = { _id: id, owner, completedAt: null, expiresAt: { $gt: now } };
  const item = await Practice.findOne(filter);
  const card = cards.get(item?.card);
  if (!card || card.topicId !== item.topic) return res.sendStatus(404);
  const { correctAnswer, explanation, options } = item.prompt;
  const correct = correctAnswer === answer;
  const saved = await Practice.updateOne(filter, { $set: { completedAt: new Date(), correct,
    expiresAt: card.expiresAt || null }, $unset: { prompt: 1 } });
  if (!saved.modifiedCount) return res.sendStatus(409);
  res.json({ correct, explanation, solution: options.find(o => o.label === correctAnswer).text,
    citation: card.citation, videoId: card.videoId, classroomId: card.classroomId, report: card.report });
});

exports.load = load;
