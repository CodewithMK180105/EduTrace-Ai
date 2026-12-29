const { quizAccess, openAttempt, completedAttempt } = require('../middleware/access');
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { startQuizAttempt, submitQuizAttempt, getQuizResults, downloadQuizPDF, generateQuizImagePDF } = require('../controllers/quiz');

const { trace } = require('../services/workflowTrace');
const agents = require('../controllers/agents');
router.post('/:quizId/agents/evaluate', protect, quizAccess, openAttempt, trace('submit'), submitQuizAttempt);
for (const action of ['revise', 'recommend']) {
  router.post('/:quizId/agents/:attemptId/' + action, protect, quizAccess, completedAttempt, trace(action), agents.guidance(action));
}

router.get('/history', protect, require('../controllers/quiz').history);
router.post('/:quizId/start', protect, quizAccess, startQuizAttempt);
router.put('/:quizId/draft', protect, quizAccess, openAttempt, require('../controllers/quiz').saveDraft);
router.post('/:quizId/submit', protect, quizAccess, openAttempt, trace('submit'), submitQuizAttempt);
router.get('/:quizId/results/:attemptId', protect, quizAccess, completedAttempt, getQuizResults);
router.get('/:quizId/download/:attemptId', protect, quizAccess, completedAttempt, downloadQuizPDF);
router.post('/:quizId/report-pdf/:attemptId', protect, quizAccess, completedAttempt, generateQuizImagePDF);

module.exports = router;
