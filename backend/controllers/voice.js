const ai = require('../services/aiClient');
const { personalVideo } = require('./personal');
const { select, SelectionError } = require('../services/selection');
const Viva = require('../models/Viva');

const languages = ['English', 'Spanish', 'French', 'German', 'Portuguese'];
const levels = ['easy', 'medium', 'hard'];
function check(ok, message = 'Check the voice session settings.') {
  if (!ok) throw new SelectionError(message);
}

async function material(owner, body) {
  const video = await personalVideo(body.videoId, owner);
  check(video, 'Material unavailable.');
  return select(video, body.selection);
}

exports.tutor = async (owner, body, onPreview, signal) => {
  const { language, question, history = [] } = body;
  check(languages.includes(language) && typeof question === 'string' && question.trim() && question.length <= 3500);
  check(Array.isArray(history) && history.length <= 12 && history.every(m =>
    ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string' && m.content.length <= 4000));
  const source = await material(owner, body);
  const answer = await ai.answer(source, question, history, { onPreview, signal, language });
  return { text: answer.text, citation: answer.citation };
};

async function nextQuestion(source, session) {
  const [question] = await ai.written(source, {
    language: session.language, difficulty: session.difficulty, marks: 5, kinds: ['short'],
    viva: true,
    previous: session.turns.map(t => ({ question: t.question, score: t.score, revision: t.revision }))
  });
  return question;
}

exports.nextLevel = (difficulty, score, uncertain) => {
  const level = levels.indexOf(difficulty);
  const change = uncertain ? 0 : score >= 4 ? 1 : score < 3 ? -1 : 0;
  return levels[Math.max(0, Math.min(2, level + change))];
};

function present(session) {
  const complete = session.turns.length === session.count;
  const total = session.turns.reduce((sum, t) => sum + t.score, 0);
  return { id: session.id, language: session.language, count: session.count, expiresAt: session.expiresAt,
    difficulty: session.difficulty, turns: session.turns, complete,
    score: complete ? Math.round(100 * total / (5 * session.count)) : null,
    question: session.current?.question, version: session.__v };
}

exports.handle = async (req, res) => {
  try {
    const body = req.body || {};
    const owner = req.user.id;
    const action = req.params.action;
    if (action === 'tutor') return res.json(await exports.tutor(owner, body));
    const source = await material(owner, body);
    const key = { owner, videoId: source._id, scope: source.selectionKey || 'all' };
    const filter = { ...key, expiresAt: { $gt: new Date() } };
    if (action === 'history') {
      const sessions = await Viva.find(filter).sort({ createdAt: -1 }).limit(10);
      return res.json({ sessions: sessions.map(present) });
    }
    if (action === 'start') {
      const { language, count, difficulty } = body;
      check(languages.includes(language) && [3, 5, 10].includes(count) && levels.includes(difficulty));
      const session = new Viva({ ...key, language, count, difficulty,
        expiresAt: new Date(Date.now() + (body.keep === true ? 720 : 1) * 3600000) });
      session.current = await nextQuestion(source, session);
      await session.save();
      return res.json({ session: present(session) });
    }
    check(typeof body.id === 'string' && /^[a-f0-9]{24}$/i.test(body.id));
    const session = await Viva.findOne({ ...filter, _id: body.id });
    if (!session) return res.status(404).json({ message: 'Viva unavailable or expired.' });
    if (action === 'remove') {
      await Viva.deleteOne({ ...key, _id: session.id });
      await require('../models/Learning').clear({ owner, vivaId: session.id });
      return res.json({ success: true });
    }
    if (body.version !== session.__v || session.turns.length === session.count) {
      return res.status(409).json({ message: 'This viva changed. Reopen it from your sessions.' });
    }
    if (action === 'answer') {
      const q = session.current;
      check(q && typeof body.answer === 'string' && body.answer.trim() && body.answer.length <= 4000);
      const answer = body.answer.trim();
      const [grade] = await ai.grade([{ question: q.question, expectedAnswer: q.expectedAnswer,
        evidence: q.sourceTimestamp.transcriptExcerpt, rubric: q.rubric, answer }], session.language);
      const score = grade.criteria.reduce((sum, c) => sum + c.score, 0);
      check(grade.criteria.length === q.rubric.length && grade.criteria.every((c,i) =>
        Number.isInteger(2*c.score) && c.score >= 0 && c.score <= q.rubric[i].marks), 'Invalid score.');
      session.turns.push({ question: q.question, topic: q.topic, answer, score,
        difficulty: session.difficulty, revision: grade.revision, uncertain: grade.uncertain,
        feedback: grade.criteria.map(c => c.feedback), citation: q.sourceTimestamp });
      session.difficulty = exports.nextLevel(session.difficulty, score, grade.uncertain);
      session.current = null;
    } else {
      check(action === 'next' && !session.current);
      session.current = await nextQuestion(source, session);
    }
    await session.save();
    return res.json({ session: present(session) });
  } catch (error) {
    if (error.name === 'VersionError') return res.status(409).json({ message: 'Reopen the updated viva.' });
    return ai.fail(res, error);
  }
};
