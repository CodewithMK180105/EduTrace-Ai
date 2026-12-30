const mongoose = require('mongoose');
const { ObjectId, Mixed } = mongoose.Schema.Types;

const source = {
  owner: { type: ObjectId, required: true },
  videoId: { type: ObjectId, required: true },
  vivaId: ObjectId,
  expiresAt: { type: Date, expires: 0 },
};
const schedule = new mongoose.Schema({
  ...source, card: String, stage: Number, due: Date, version: Number, reviews: [Date]
});
schedule.index({ owner: 1, card: 1 }, { unique: true });

const practice = new mongoose.Schema({
  ...source, topic: String, card: String, difficulty: String,
  prompt: Mixed, completedAt: Date, correct: Boolean
}, { timestamps: true });
practice.index({ owner: 1, topic: 1, completedAt: 1 });
practice.index({ owner: 1, topic: 1 }, { unique: true, partialFilterExpression: { completedAt: null } });

exports.Schedule = mongoose.model('CardSchedule', schedule);
exports.Practice = mongoose.model('TopicPractice', practice);
exports.clear = async filter => {
  await Promise.all([exports.Schedule.deleteMany(filter), exports.Practice.deleteMany(filter)]);
};
