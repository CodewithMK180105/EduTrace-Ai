const ai = require('../services/aiClient');
const personal = require('./personal');

exports.plan = async (req, res) => {
  try {
    const { question } = req.body || {};
    if (typeof question !== 'string' || !question.trim() || question.length > 4000) {
      return res.status(400).json({ success: false, message: 'Enter a study goal of up to 4000 characters.' });
    }
    res.json({ success: true, plan: await ai.plan(question.trim()) });
  } catch (error) { return ai.fail(res, error); }
};

// Explicit actions enter the same owner and selection checks as manual study tools.
exports.study = action => (req, res) => {
  const body = req.body || {};
  if (action === 'assess') {
    req.body = { ...body, numMCQs: body.numMCQs ?? body.count };
    return personal.generateQuiz(req, res);
  }
  const { videoId, selection, question } = body;
  req.body = { videoId, selection, question, mode: action === 'explain' ? 'doubt' : 'summary' };
  return personal.generateSummaryAndDoubts(req, res);
};

function targets(quiz, attempt) {
  const rows = [...quiz.mcqs, ...quiz.shortAnswerQuestions].map(q => {
    const answers = q.kind ? attempt.saqAnswers : attempt.mcqAnswers;
    const a = answers.find(row => String(row.questionId) === q.id);
    const maximum = q.kind ? q.maxMarks : quiz.mcqMarks;
    const score = q.kind ? a?.score || 0 : a?.isCorrect ? maximum : 0;
    const source = q.sourceTimestamp || {};
    const item = {
      topic: (q.topic || 'General').slice(0, 200),
      question: q.question.slice(0, 2000),
      evidence: (source.transcriptExcerpt || '').slice(0, 3000),
      score, maximum,
      feedback: (a?.review?.feedback || (a?.review?.by ? '' : a?.revision) || '').slice(0, 600),
      provisional: !!a?.uncertain && !a?.review?.by
    };
    const citation = source.pageNumber ? { pageNumber: source.pageNumber } :
      { startTime: source.startTime, endTime: source.endTime };
    return { questionId: q.id, citation, item };
  });
  const missed = rows.filter(r => r.item.score < r.item.maximum);
  return (missed.length ? missed : rows)
    .sort((a, b) => a.item.score / a.item.maximum - b.item.score / b.item.maximum)
    .slice(0, 5);
}

// Mounted only after quizAccess and completedAttempt. The request body is never
// a source of scores, question text, instructor feedback or citation coordinates.
exports.guidance = action => async (req, res) => {
  try {
    const output = await exports.advise(action, req.quiz, req.attempt);
    return res.json({ success: true, ...output });
  } catch (error) { return ai.fail(res, error); }
};

exports.advise = async (action, quiz, attempt) => {
  const rows = targets(quiz, attempt);
  if (!rows.length) throw new (require('../services/selection').SelectionError)('No questions to review.');
  const result = await ai.guidance(action, {
    language: quiz.language || 'English', items: rows.map(row => row.item)
  });
  function attach({ index, ...content }) {
    const { questionId, citation, item } = rows[index];
    return { ...content, questionId, citation: { ...citation, evidence: item.evidence }, topic: item.topic, provisional: item.provisional };
  }
  const output = action === 'revise' ? { cards: result.cards.map(attach) } : { activity: attach(result) };
  return output;
};
