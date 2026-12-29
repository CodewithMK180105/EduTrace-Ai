const mongoose = require('mongoose');
const { ObjectId, Mixed } = mongoose.Schema.Types;

const schema = new mongoose.Schema({
  owner: { type: ObjectId, required: true },
  requestId: { type: String, required: true },
  fingerprint: String,
  videoId: { type: ObjectId, required: true },
  quizId: ObjectId,
  attemptId: ObjectId,
  gradeVersion: Number,
  steps: [String],
  selection: Mixed,
  question: String,
  goal: String,
  title: String,
  classroomId: ObjectId,
  settings: Mixed,
  cursor: { type: Number, default: 0 },
  outputs: { type: Mixed, default: () => ({}) },
  status: { type: String, enum: ['ready', 'awaiting_submission', 'awaiting_review', 'completed'], default: 'ready' },
  lease: String,
  expires: Date
}, { timestamps: true, optimisticConcurrency: true });

schema.index({ owner: 1, requestId: 1 }, { unique: true });
schema.index({ owner: 1, _id: -1 });
module.exports = mongoose.model('StudyWorkflow', schema);
