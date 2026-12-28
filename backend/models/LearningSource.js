const mongoose = require('mongoose');
const { ObjectId } = mongoose.Schema.Types;

// YouTube sources use the existing video ID so historical references stay valid.
const schema = new mongoose.Schema({
  sourceType: { type: String, required: true, enum: ['youtube', 'pdf'] },
  ownerId: { type: ObjectId, ref: 'User', required: true },
  classroomId: { type: ObjectId, ref: 'Classroom', default: null },
  title: { type: String, required: true },
  videoId: { type: ObjectId, ref: 'Video', required: true, unique: true }
}, { timestamps: true });

module.exports = mongoose.model('LearningSource', schema);
