const { isObjectIdOrHexString } = require('mongoose');
const Classroom = require('../models/Classroom');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');

const missing = (res, resource) =>
  res.status(404).json({ success: false, message: resource + ' not found' });

function classroomAccess(ownerOnly) {
  return async (req, res, next) => {
    const { classroomId } = req.params;
    if (!isObjectIdOrHexString(classroomId)) return missing(res, 'Classroom');
    const classroom = await Classroom.findById(classroomId);
    if (!classroom) return missing(res, 'Classroom');
    const owner = String(classroom.instructorId) === req.user.id;
    if (!owner && (ownerOnly || !classroom.students.some(id => String(id) === req.user.id))) {
      return missing(res, 'Classroom');
    }
    req.classroom = classroom;
    req.isClassOwner = owner;
    next();
  };
}

exports.classOwner = classroomAccess(true);
exports.classMember = classroomAccess(false);

exports.quizAccess = async (req, res, next) => {
  const { quizId } = req.params;
  if (!isObjectIdOrHexString(quizId)) return missing(res, 'Quiz');
  const quiz = await Quiz.findById(quizId);
  if (!quiz?.isPublished) return missing(res, 'Quiz');
  if (quiz.classroomId) {
    const enrolled = await Classroom.exists({ _id: quiz.classroomId, students: req.user.id });
    if (!enrolled) return missing(res, 'Quiz');
  } else if (quiz.mode === 'college' || String(quiz.createdBy) !== req.user.id) {
    return missing(res, 'Quiz');
  }
  req.quiz = quiz;
  next();
};

function attemptAccess(status) {
  return async (req, res, next) => {
    const id = req.params.attemptId ?? req.body?.attemptId;
    if (!isObjectIdOrHexString(id)) return missing(res, 'Attempt');
    req.attempt = await QuizAttempt.findOne({
      _id: id, quizId: req.params.quizId, studentId: req.user.id, status
    });
    if (!req.attempt) return missing(res, 'Attempt');
    next();
  };
}

exports.openAttempt = attemptAccess('in-progress');
exports.completedAttempt = attemptAccess('completed');
