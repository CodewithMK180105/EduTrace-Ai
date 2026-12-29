const ai = require('./aiClient');
const { SelectionError } = require('./selection');

function check(ok, message = 'Invalid assessment settings.') {
  if (!ok) throw new SelectionError(message);
}

exports.settings = body => {
  const { numMCQs = 10, short = 0, long = 0, scenario = 0, mcqMarks = 1,
    writtenMarks = 5, timeLimit = 0, format = 'practice', difficulty = 'medium',
    bloom = 'understand', language = 'English' } = body;
  const count = short + long + scenario;
  check([numMCQs, short, long, scenario].every(n => Number.isInteger(n) && n >= 0)
    && count <= 10 && count + numMCQs > 0 && count + numMCQs <= 25,
  'Choose 1–25 questions, including at most 10 written questions.');
  check(Number.isInteger(mcqMarks) && mcqMarks >= 1 && mcqMarks <= 10
    && Number.isInteger(writtenMarks) && writtenMarks >= 2 && writtenMarks <= 20);
  check(['practice', 'exam'].includes(format) && Number.isInteger(timeLimit)
    && timeLimit >= (format === 'exam' ? 1 : 0) && timeLimit <= 180, 'Exams require 1–180 minutes.');
  check(['easy', 'medium', 'hard'].includes(difficulty)
    && ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'].includes(bloom)
    && ['English', 'Spanish', 'French', 'German', 'Portuguese'].includes(language));
  const kinds = ['short', 'long', 'scenario'].flatMap(k => Array(body[k] ?? 0).fill(k));
  return { numMCQs, kinds, writtenMarks, language, bloom, difficulty, format, timeLimit, mcqMarks };
};

exports.build = async (video, body) => {
  const { numMCQs, kinds, writtenMarks, language, bloom, difficulty, format, timeLimit, mcqMarks } = exports.settings(body);
  const count = kinds.length;
  const [mcqs, shortAnswerQuestions] = await Promise.all([
    numMCQs ? ai.generateQuiz(video, numMCQs, difficulty, { language, bloom }) : [],
    count ? ai.written(video, { language, bloom, difficulty, kinds, marks: writtenMarks }) : []
  ]);
  return { language, bloom, difficulty, format, timeLimit, mcqMarks, mcqs, shortAnswerQuestions,
    totalMCQs: mcqs.length, totalSAQs: shortAnswerQuestions.length };
};

exports.answers = (quiz, body) => {
  function rows(list = [], questions, field, valid) {
    const seen = new Set();
    check(Array.isArray(list) && list.length <= questions.length, 'Invalid answer count.');
    return list.map(item => {
      const id = item?.questionId;
      check(!seen.has(id) && questions.some(q => String(q._id) === id) && valid(item[field]),
        'Invalid or duplicate answer.');
      seen.add(id);
      return { questionId: id, [field]: item[field] };
    });
  }
  return {
    mcqAnswers: rows(body.mcqAnswers, quiz.mcqs, 'selectedAnswer', a => ['A','B','C','D'].includes(a)),
    saqAnswers: rows(body.saqAnswers, quiz.shortAnswerQuestions, 'answer', a => typeof a === 'string' && a.length <= 5000)
  };
};

exports.score = async (quiz, answers) => {
  const mcqAnswers = quiz.mcqs.map(q => {
    const selectedAnswer = answers.mcqAnswers.find(a => a.questionId === q.id)?.selectedAnswer;
    return { questionId: q.id, selectedAnswer, isCorrect: !!selectedAnswer && selectedAnswer === q.correctAnswer };
  });
  const responses = [];
  const saqAnswers = quiz.shortAnswerQuestions.map(q => {
    const answer = answers.saqAnswers.find(a => a.questionId === q.id)?.answer.trim() || '';
    if (answer) responses.push({ question: q.question, expectedAnswer: q.expectedAnswer,
      evidence: q.sourceTimestamp.transcriptExcerpt, answer,
      rubric: q.rubric.map(({ description, marks }) => ({ description, marks })) });
    return { questionId: q.id, answer };
  });
  const grades = responses.length ? await ai.grade(responses, quiz.language) : [];
  let index = 0;
  for (const [i, row] of saqAnswers.entries()) {
    const q = quiz.shortAnswerQuestions[i];
    const grade = row.answer ? grades[index++] : {
      criteria: q.rubric.map(() => ({ score: 0, feedback: 'Unanswered' })),
      revision: 'Review the cited material and try explaining it.', uncertain: false
    };
    if (!grade || grade.criteria.length !== q.rubric.length || grade.criteria.some((c, j) =>
      !Number.isInteger(c.score * 2) || c.score < 0 || c.score > q.rubric[j].marks)) throw Error('Invalid grade');
    const score = grade.criteria.reduce((sum, c) => sum + c.score, 0);
    Object.assign(row, { criteria: grade.criteria, score, aiScore: score,
      revision: grade.revision, uncertain: grade.uncertain });
  }
  const mcqScore = mcqAnswers.filter(a => a.isCorrect).length;
  const writtenBonus = saqAnswers.reduce((sum, a, i) => sum + 3 * a.score / quiz.shortAnswerQuestions[i].maxMarks, 0);
  const coinsEarned = 4 * mcqScore - mcqAnswers.length + Math.floor(writtenBonus);
  return { mcqAnswers, saqAnswers, mcqScore, coinsEarned,
    totalScore: exports.summary(quiz, { mcqAnswers, saqAnswers }).percentage };
};

exports.summary = (quiz, attempt) => {
  const topics = new Map();
  const sections = [];
  for (const [name, questions, answers] of [
    ['Multiple choice', quiz.mcqs, attempt.mcqAnswers], ['Written', quiz.shortAnswerQuestions, attempt.saqAnswers]
  ]) {
    if (!questions.length) continue;
    const section = { name, score: 0, max: 0 };
    for (const q of questions) {
      const a = answers.find(x => String(x.questionId) === q.id);
      const topic = q.topic || 'General';
      if (!topics.has(topic)) topics.set(topic, { name: topic, score: 0, max: 0 });
      for (const group of [section, topics.get(topic)]) {
        group.score += q.kind ? a?.score || 0 : a?.isCorrect ? quiz.mcqMarks : 0;
        group.max += q.kind ? q.maxMarks : quiz.mcqMarks;
      }
    }
    sections.push(section);
  }
  const sum = field => sections.reduce((n, s) => n + s[field], 0);
  return { sections, topics: [...topics.values()], percentage: Math.round(100 * sum('score') / (sum('max') || 1)) };
};
