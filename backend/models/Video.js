const mongoose = require('mongoose');

const videoSchema = new mongoose.Schema({
  sourceType: { type: String, enum: ['pdf', 'youtube'], default: 'youtube' },
  fileStorage: { type: String, enum: ['private', 'imagekit'] },
  imagekitFile: { type: new mongoose.Schema({ fileId: String, filePath: String }, { _id: false }), select: false },
  indexVersion: String,
  indexState: { type: String, enum: ['queued', 'ready', 'failed'] },
  indexRef: { revision: String, count: Number },
  pdfFile: { type: Buffer, select: false },
  pageCount: Number,
  chapters: [{ title: String, start: Number, end: Number }],
  youtubeUrl: { type: String, required() { return this.sourceType !== 'pdf'; } },
  youtubeVideoId: { type: String },
  playerTitle: Boolean,
  title: { type: String },
  thumbnail: { type: String },
  duration: { type: Number }, // seconds
  audioUrl: { type: String },
  transcript: {
    raw: { type: String },
    segments: [
      {
        text: { type: String },
        pageNumber: Number,
        startTime: { type: Number },
        endTime: { type: Number }
      }
    ]
  },
  transcriptVerified: { type: Boolean, default: false },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  classroomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Classroom', default: null },
  mode: { type: String, enum: ['personal', 'college'] },
  summary: {
    shortSummary: { type: String },
    detailedSummary: { type: String },
    keyTopics: [
      {
        topic: String,
        points: [String],
        citation: { pageNumber: Number, timestampRange: String, evidence: String },
        description: String,
        timestamp: { startTime: Number, endTime: Number }
      }
    ],
    takeaways: [String],
    keyTerms: [
      { term: String, definition: String }
    ],
    summaryCitation: {
      evidence: String,
      pageNumber: Number,
      timestampRange: String,
      youtubeVideoTitle: String
    },
    doubts: { type: String },
    doubtsCitation: {
      evidence: String,
      pageNumber: Number,
      timestampRange: String,
      youtubeVideoTitle: String
    },
    generatedAt: { type: Date }
  }
}, { timestamps: true });

videoSchema.index({ uploadedBy: 1, mode: 1, createdAt: -1 });
videoSchema.index({ youtubeVideoId: 1, mode: 1, classroomId: 1 });

module.exports = mongoose.model('Video', videoSchema);
