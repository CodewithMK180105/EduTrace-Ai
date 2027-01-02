const express = require('express');
const router = express.Router();
const documents = require('../controllers/documents');
const { submitVideo, generateQuiz, generateSummaryAndDoubts, getVideo, getPersonalHistory, generateTranscript, deleteVideo } = require('../controllers/personal');
const { protect } = require('../middleware/auth');

const { trace } = require('../services/workflowTrace');
const learning = require('../controllers/learning');
router.get('/learning', protect, learning.profile);
router.put('/learning/goal', protect, learning.goal);
router.post('/learning/review', protect, learning.review);
router.post('/learning/practice', protect, learning.start);
router.post('/learning/answer', protect, learning.answer);

const workflows = require('../controllers/workflows');
router.post('/workflows', protect, trace('create'), workflows.create);
router.get('/workflows', protect, trace('list'), workflows.list);
router.get('/workflows/:id', protect, trace('get'), workflows.get);
router.post('/workflows/:id/resume', protect, trace('resume'), workflows.resume);

const agents = require('../controllers/agents');
router.post('/agents/plan', protect, trace('plan'), agents.plan);
for (const action of ['explain', 'summarize', 'assess']) {
  router.post('/agents/' + action, protect, trace(action), agents.study(action));
}

router.post('/voice/:action', protect, require('../controllers/voice').handle);
router.post('/video', protect, submitVideo);
router.post('/pdf', protect, express.raw({ type: 'application/pdf', limit: '8mb', inflate: false }), documents.upload);
router.get('/pdf/:id/file', protect, documents.file);
router.get('/history', protect, getPersonalHistory);
router.get('/video/:videoId', protect, getVideo);
router.put('/video/:videoId/title', protect, require('../controllers/personal').savePlayerTitle);
router.post('/generate-quiz', protect, generateQuiz);
router.post('/generate-summary', protect, generateSummaryAndDoubts);
router.post('/generate-transcript', protect, generateTranscript);
router.delete('/video/:videoId', protect, deleteVideo);

module.exports = router;
