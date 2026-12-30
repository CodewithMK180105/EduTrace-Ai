const mongoose = require('mongoose');
const { ObjectId, Mixed } = mongoose.Schema.Types;

// Only text and source coordinates. Never accept a recording or a client rubric.
const schema = new mongoose.Schema({
  owner: { type: ObjectId, required: true },
  videoId: { type: ObjectId, required: true },
  scope: String,
  language: String,
  count: Number,
  difficulty: String,
  current: Mixed,
  turns: [Mixed],
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true, optimisticConcurrency: true });
schema.index({ owner: 1, videoId: 1, scope: 1, createdAt: -1 });
module.exports = mongoose.model('Viva', schema);
