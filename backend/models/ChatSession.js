const mongoose = require('mongoose');

const chatSessionSchema = new mongoose.Schema({
  videoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Video', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  selectionKey: String,
  messages: [
    {
      role: { type: String, enum: ['user', 'assistant'] },
      content: { type: String },
      timestampRange: String,
      youtubeVideoTitle: String,
      shortAnswer: { type: String },
      mainAnswer: { type: String },
      evidence: [
        {
          pageNumber: Number,
          transcriptExcerpt: { type: String },
          timestamp: {
            startTime: Number,
            endTime: Number
          },
          relevanceNote: { type: String }
        }
      ],
      confidenceLevel: { type: String, enum: ['high', 'medium', 'low'] },
      timestamp: { type: Date, default: Date.now }
    }
  ]
}, { timestamps: true });

chatSessionSchema.index({ userId: 1, videoId: 1, selectionKey: 1, updatedAt: -1 });

module.exports = mongoose.model('ChatSession', chatSessionSchema);
