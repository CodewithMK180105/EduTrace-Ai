const { classMember, classOwner } = require('../middleware/access');
const express = require('express');
const router = express.Router();
const { protect, instructorAuth } = require('../middleware/auth');
const {
  createClassroom,
  getInstructorClasses,
  joinClassroom,
  getClassroomById,
  addVideoToClassroom,
  verifyTranscript,
  generateClassroomQuiz,
  publishQuiz,
  getStudentClasses,
  getClassroomQuizzes,
  getClassroomAnalytics
} = require('../controllers/classroom');

// Instructor routes
router.post('/create', protect, instructorAuth, createClassroom);
router.get('/instructor/my-classes', protect, instructorAuth, getInstructorClasses);
router.post('/:classroomId/video', protect, instructorAuth, classOwner, addVideoToClassroom);
router.put('/:classroomId/video/:videoId/transcript', protect, instructorAuth, classOwner, verifyTranscript);
router.post('/:classroomId/generate-quiz', protect, instructorAuth, classOwner, generateClassroomQuiz);
router.put('/:classroomId/quiz/:quizId/publish', protect, instructorAuth, classOwner, publishQuiz);
router.get('/:classroomId/analytics', protect, instructorAuth, classOwner, getClassroomAnalytics);

const reviews = require('../controllers/reviews');
router.get('/:classroomId/reviews', protect, instructorAuth, classOwner, reviews.list);
router.put('/:classroomId/reviews/:attemptId/:questionId', protect, instructorAuth, classOwner, reviews.update);

// Student routes
router.post('/join', protect, joinClassroom);
router.get('/student/my-classes', protect, getStudentClasses);
router.get('/:classroomId/quizzes', protect, classMember, getClassroomQuizzes);

// General route
router.get('/:classroomId', protect, classMember, getClassroomById);

module.exports = router;
