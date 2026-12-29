const mongoose = require('mongoose');

const quizAttemptSchema = new mongoose.Schema({
  quizId: { type: mongoose.Schema.Types.ObjectId, ref: 'Quiz', required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  classroomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', default: null },
  attemptKey: { type: String, unique: true, sparse: true },
  gradeVersion: Number,
  draft: mongoose.Schema.Types.Mixed,
  mcqAnswers: [
    {
      questionId: { type: mongoose.Schema.Types.ObjectId },
      selectedAnswer: { type: String }, // A, B, C, D
      isCorrect: { type: Boolean },
      timeTaken: { type: Number } // seconds
    }
  ],
  saqAnswers: [
    {
      questionId: { type: mongoose.Schema.Types.ObjectId },
      answer: { type: String },
      criteria: [{ _id: false, score: Number, feedback: String }],
      revision: String,
      uncertain: Boolean,
      aiScore: Number,
      review: { score: Number, feedback: String, by: mongoose.Schema.Types.ObjectId, at: Date },
      score: { type: Number, default: 0 }
    }
  ],
  totalScore: { type: Number, default: 0 }, // percentage
  mcqScore: { type: Number, default: 0 }, // raw count
  coinsEarned: { type: Number, default: 0 },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date },
  status: { type: String, enum: ['in-progress', 'completed', 'abandoned'], default: 'in-progress' }
}, { timestamps: true });

quizAttemptSchema.index({ quizId: 1, studentId: 1, status: 1 });

quizAttemptSchema.index({ studentId: 1, status: 1, completedAt: -1, _id: -1 });

module.exports = mongoose.model('QuizAttempt', quizAttemptSchema);
