const Video = require('../models/Video');
const { fetchTranscript, parseTranscriptSegments } = require('../services/transcriptService');
const ai = require('../services/aiClient');
const jobs = require('../services/indexJobs');
const files = require('../services/files');
const { select } = require('../services/selection');
const sources = require('../services/learningSources');
const LearningSource = require('../models/LearningSource');
const ChatSession = require('../models/ChatSession');
const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
function personalVideo(id, userId) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/i.test(id)) return null;
  return Video.findOne({ _id: id, uploadedBy: userId, mode: 'personal' });
}

exports.personalVideo = personalVideo;
const { displayTitle } = require('../services/videoTitle');

exports.savePlayerTitle = async (req, res) => {
  const { title, youtubeVideoId } = req.body || {};
  if (typeof title !== 'string' || !title.trim() || title.length > 200 ||
      typeof youtubeVideoId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(youtubeVideoId) ||
      !/^[a-f0-9]{24}$/i.test(req.params.videoId)) return res.sendStatus(400);
  const video = await Video.findOneAndUpdate({
    _id: req.params.videoId, uploadedBy: req.user.id, mode: 'personal',
    sourceType: { $ne: 'pdf' }, youtubeVideoId
  }, { $set: { title: title.trim(), playerTitle: true } }, { returnDocument: 'after' }).select('title');
  if (!video) return res.sendStatus(404);
  await LearningSource.updateOne({ _id: video._id, ownerId: req.user.id }, { $set: { title: video.title } });
  res.sendStatus(204);
};

exports.getVideo = async (req, res) => {
  try {
    const video = await personalVideo(req.params.videoId, req.user.id);
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    // If transcript segments are empty, try to find from another video with same youtubeVideoId
    if ((!video.transcript?.segments || video.transcript.segments.length === 0) && video.youtubeVideoId) {
      const siblingVideo = await Video.findOne({
        youtubeVideoId: video.youtubeVideoId, uploadedBy: req.user.id, mode: 'personal',
        _id: { $ne: video._id },
        'transcript.segments.0': { $exists: true } // has at least one segment
      });

      if (siblingVideo) {
        video.transcript = siblingVideo.transcript;
        await video.save();
        console.log(`[getVideo] Copied transcript from sibling video ${siblingVideo._id} to ${video._id}`);
      }
    }

    video.title = displayTitle(video);
    // Fetch quiz history for this video, including attempt status
    const quizzes = await Quiz.find({ videoId: video._id, createdBy: req.user.id })
      .select('title createdAt difficulty totalMCQs totalSAQs isPublished')
      .sort({ createdAt: -1 })
      .lean();

    const completed = await QuizAttempt.find({
      quizId: { $in: quizzes.map(q => q._id) }, studentId: req.user.id, status: 'completed'
    }).select('quizId').lean();
    const attempts = new Map(completed.map(a => [String(a.quizId), a._id]));
    for (const q of quizzes) {
      q.completedAttemptId = attempts.get(String(q._id)) || null;
      q.isCompleted = Boolean(q.completedAttemptId);
    }

    res.status(200).json({ 
      success: true, 
      video,
      quizzes
    });
  } catch (error) {
    return ai.fail(res, error);
  }
};

exports.submitVideo = async (req, res) => {
  try {
    const { youtubeUrl, transcript, audioUrl } = req.body;

    let transcriptData;

    // If transcript is provided in body (from advanced pipeline), use it
    if (transcript) {
      console.log('Using pre-extracted transcript from request body');
      
      if (typeof transcript === 'string') {
        transcriptData = {
          raw: transcript,
          segments: parseTranscriptSegments(transcript)
        };
      } else {
        transcriptData = transcript;
        // If segments are missing but we have raw text, parse it
        if ((!transcriptData.segments || transcriptData.segments.length === 0) && (transcriptData.raw || transcriptData.timestampedTranscript)) {
          transcriptData.segments = parseTranscriptSegments(transcriptData.raw || transcriptData.timestampedTranscript);
        }
      }

      // Helper to get videoId if not present
      if (!transcriptData.videoId) {
        const { extractVideoId } = require('../services/transcriptService');
        transcriptData.videoId = extractVideoId(youtubeUrl);
      }
    } else {
      // Fallback to basic transcript fetch using the new youtube-transcript-plus
      try {
        transcriptData = await fetchTranscript(youtubeUrl);
      } catch (e) {
        return res.status(400).json({ success: false, error: 'TRANSCRIPT_NOT_AVAILABLE', message: e.message });
      }
    }

    // Save Video entry
    const video = await Video.create({
      youtubeUrl,
      youtubeVideoId: transcriptData.videoId || (youtubeUrl.includes('v=') ? youtubeUrl.split('v=')[1].split('&')[0] : youtubeUrl.split('/').pop()),
      title: transcriptData.title || 'YouTube Video',
      thumbnail: `https://img.youtube.com/vi/${transcriptData.videoId}/default.jpg`,
      transcript: await ai.processTranscript(transcriptData),
      uploadedBy: req.user.id,
      mode: 'personal',
      audioUrl: null
    });
    await sources.register(video);
    await jobs.schedule(video);

    res.status(200).json({
      success: true,
      video,
      message: 'Video added successfully with transcript.'
    });

  } catch (error) {
    return ai.fail(res, error);
  }
};

exports.buildQuiz = buildQuiz;
async function buildQuiz(video, owner, body) {
    const selected = select(video, body.selection);
    const assessment = await require('../services/assessment').build(selected, body);
    const quiz = await Quiz.create({
      title: `${video.title} Quiz`,
      videoId: video._id,
      createdBy: owner,
      mode: 'personal',
      ...assessment,
      isPublished: true
    });

    return { _id: quiz._id, title: quiz.title, totalMCQs: quiz.totalMCQs, totalSAQs: quiz.totalSAQs };
}

exports.generateQuiz = async (req, res) => {
  try {
    const { videoId } = req.body;

    const video = await personalVideo(videoId, req.user.id);
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    const quiz = await buildQuiz(video, req.user.id, req.body);
    res.status(200).json({ success: true, quiz });
  } catch (error) {
    console.error(`[Personal Quiz] Error: ${error.message}`);
    return ai.fail(res, error);
  }
};

exports.generateSummaryAndDoubts = async (req, res) => {
  try {
    const { videoId, mode = 'summary', question } = req.body;
    const video = await personalVideo(videoId, req.user.id);
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    if (!['summary', 'doubt'].includes(mode) || (mode === 'doubt' && !question)) {
      return res.status(400).json({ success: false, message: 'Invalid mode or missing question.' });
    }
    const selected = select(video, req.body.selection);
    const result = await ai.answer(selected, mode === 'doubt' ? question : undefined, [], { refresh: req.body.refresh === true });
    const notes = { shortSummary: result.text, summaryCitation: result.citation,
      keyTopics: result.keyTopics || [], keyTerms: result.keyTerms || [], takeaways: result.takeaways || [] };
    if (selected.selectionKey) {
      const summary = mode === 'summary'
        ? notes
        : { doubts: result.text, doubtsCitation: result.citation };
      return res.json({ success: true, summary });
    }
    if (mode === 'summary') {
      Object.assign(video.summary, notes);
    } else {
      video.summary.doubts = result.text;
      video.summary.doubtsCitation = result.citation;
    }
    video.summary.generatedAt = new Date();
    await video.save();
    res.status(200).json({ success: true, summary: video.summary });
  } catch (error) {
    console.error('[SummaryAndDoubts] Controller Error:', error);
    return ai.fail(res, error);
  }
};

exports.getPersonalHistory = async (req, res) => {
  try {
    const rows = await Video.find({ uploadedBy: req.user.id, mode: 'personal' }, {
      title: 1, sourceType: 1, pageCount: 1, youtubeVideoId: 1, thumbnail: 1, createdAt: 1,
      playerTitle: 1, 'summary.keyTopics.topic': 1, 'transcript.segments': { $slice: 20 }
    }).sort({ createdAt: -1 }).lean();
    const videos = rows.map(row => {
      const { transcript, summary, playerTitle, ...item } = row;
      return { ...item, title: displayTitle(row) };
    });
    res.status(200).json({ success: true, videos });
  } catch (error) {
    return ai.fail(res, error);
  }
};

exports.generateTranscript = async (req, res) => {
  try {
    const { videoId } = req.body;
    const video = await personalVideo(videoId, req.user.id);
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    if (video.sourceType === 'pdf') return res.status(400).json({ message: 'PDFs do not have captions.' });
    const transcriptData = await fetchTranscript(video.youtubeUrl);

    video.transcript = await ai.processTranscript(transcriptData);
    video.youtubeVideoId = transcriptData.videoId;
    video.indexRef = undefined;
    video.summary = undefined;
    await video.save();
    await jobs.schedule(video);

    res.status(200).json({ 
      success: true, 
      transcript: video.transcript,
      message: 'Transcript generated successfully.'
    });
  } catch (error) {
    console.error(`[Transcript] Error: ${error.message}`);
    return ai.fail(res, error);
  }
};

exports.deleteVideo = async (req, res) => {
  try {
    const { videoId } = req.params;
    const video = await personalVideo(videoId, req.user.id);
    
    if (!video) {
      return res.status(404).json({ success: false, message: 'Video not found' });
    }

    await jobs.cancelLocal(video._id);
    await ai.removeSource(video);
    await files.remove(video);
    const quizIds = await Quiz.find({ videoId }).distinct('_id');
    await QuizAttempt.deleteMany({ quizId: { $in: quizIds } });
    await Quiz.deleteMany({ videoId });
    await require('../models/Learning').clear({ videoId });
    await require('../models/Viva').deleteMany({ videoId });
    await ChatSession.deleteMany({ videoId });
    await require('../models/StudyWorkflow').deleteMany({ videoId });
    await LearningSource.deleteOne({ _id: video._id });

    // Delete the video

    await Video.findByIdAndDelete(videoId);

    console.log(`[Delete] Video ${videoId} and associated data deleted by user ${req.user.id}`);

    res.status(200).json({ 
      success: true, 
      message: 'Video and all associated data deleted successfully' 
    });
  } catch (error) {
    console.error(`[Delete] Error deleting video: ${error.message}`);
    return ai.fail(res, error);
  }
};
