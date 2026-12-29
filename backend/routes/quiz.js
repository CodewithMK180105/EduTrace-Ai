const { quizAccess, openAttempt, completedAttempt } = require('../middleware/access');
const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth');
const { startQuizAttempt, submitQuizAttempt, getQuizResults, downloadQuizPDF, generateQuizImagePDF } = require('../controllers/quiz');

router.get('/history', protect, require('../controllers/quiz').history);
router.post('/:quizId/start', protect, quizAccess, startQuizAttempt);
router.put('/:quizId/draft', protect, quizAccess, openAttempt, require('../controllers/quiz').saveDraft);
router.post('/:quizId/submit', protect, quizAccess, openAttempt, submitQuizAttempt);
router.get('/:quizId/results/:attemptId', protect, quizAccess, completedAttempt, getQuizResults);
router.get('/:quizId/download/:attemptId', protect, quizAccess, completedAttempt, downloadQuizPDF);
router.post('/:quizId/report-pdf/:attemptId', protect, quizAccess, completedAttempt, generateQuizImagePDF);

module.exports = router;
