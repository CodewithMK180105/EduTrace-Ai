const mongoose = require('mongoose');
const ChatSession = require('../models/ChatSession');
const Video = require('../models/Video');
const Classroom = require('../models/Classroom');
const ai = require('../services/aiClient');
const { select } = require('../services/selection');

async function accessibleVideo(videoId, userId, full = false) {
  const fields = full ? undefined : '-transcript -summary';
  const lookup = mongoose.isObjectIdOrHexString(videoId) ? { _id: videoId } : { youtubeVideoId: videoId };
  const personal = await Video.findOne({ ...lookup, uploadedBy: userId, mode: 'personal' }, fields);
  if (personal) return personal;
  const classes = await Classroom.distinct('_id', {
    $or: [{ instructorId: userId }, { students: userId }]
  });
  return Video.findOne({ ...lookup, mode: 'college', classroomId: { $in: classes } }, fields);
}

exports.askQuestion = async (req, res) => {
  try {
    const { question, sessionId } = req.body;
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ success: false, message: 'Question required.' });
    }
    const video = await accessibleVideo(req.params.videoId, req.user.id, Boolean(req.body?.selection));
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });
    const selected = select(video, req.body.selection);
    const scope = { videoId: video._id, userId: req.user.id };
    if (selected.selectionKey) scope.selectionKey = selected.selectionKey;
    const session = !sessionId ? new ChatSession(scope) :
      mongoose.isObjectIdOrHexString(sessionId) && await ChatSession.findOne({ ...scope, _id: sessionId });
    if (!session || session.selectionKey !== selected.selectionKey) return res.status(404).json({ success: false, message: 'Chat session not found' });

    const streaming = req.headers?.accept === 'application/x-ndjson';
    function send(event) {
      if (!res.headersSent) res.set({
        'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no'
      });
      if (!res.destroyed) res.write(JSON.stringify(event) + '\n');
    }
    const { text, evidence, citation } = await ai.answer(selected, question, session.messages, {
      saveReference: async (loaded, reference) => {
        if (!Video.db.readyState) return;
        if (!loaded.indexVersion) await require('../services/learningSources').register(loaded);
        await Video.updateOne({
          _id: loaded._id, indexVersion: loaded.indexVersion || { $exists: false }
        }, { $set: { indexRef: reference, indexState: 'ready' } });
      },
      loadSource: () => accessibleVideo(String(video._id), req.user.id, true),
      onPreview: streaming ? preview => send({ preview }) : undefined
    });
    const response = {
      role: 'assistant', mainAnswer: text,
      evidence: evidence ? [{
        transcriptExcerpt: evidence.text, pageNumber: evidence.pageNumber,
        timestamp: { startTime: evidence.startTime, endTime: evidence.endTime }
      }] : [],
      timestampRange: citation?.timestampRange,
      youtubeVideoTitle: video.title,
      confidenceLevel: evidence ? 'medium' : 'low',
      timestamp: new Date()
    };
    session.messages.push({ role: 'user', content: question }, response);
    await session.save();
    const result = { success: true, sessionId: session._id, selectionKey: selected.selectionKey, response };
    if (!streaming) return res.json(result);
    send(result);
    return res.end();
  } catch (error) {
    if (res.headersSent) return res.end(JSON.stringify({ error: ai.chatError(error) }) + '\n');
    return ai.fail(res, error);
  }
};

exports.getChatHistory = async (req, res) => {
  try {
    const video = await accessibleVideo(req.params.videoId, req.user.id, Boolean(req.body?.selection));
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });
    const { selectionKey } = select(video, req.body?.selection);
    const sessions = await ChatSession.find({
      videoId: video._id, userId: req.user.id, selectionKey: selectionKey || null
    }).sort({ updatedAt: -1 });
    return res.json({ success: true, sessions, youtubeVideoId: video.youtubeVideoId });
  } catch (error) {
    if (res.headersSent) return res.end(JSON.stringify({ error: ai.chatError(error) }) + '\n');
    return ai.fail(res, error);
  }
};

exports.accessibleVideo = accessibleVideo;
