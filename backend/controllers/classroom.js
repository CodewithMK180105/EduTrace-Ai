const studentQuizFields = '-mcqs -shortAnswerQuestions';
const { select } = require('../services/selection');
const { build } = require('../services/assessment');
const Classroom = require('../models/Classroom');
const Video = require('../models/Video');
const Quiz = require('../models/Quiz');
const User = require('../models/User');
const generateClassCode = require('../utils/classCodeGenerator');
const { fetchTranscript } = require('../services/transcriptService');
const ai = require('../services/aiClient');
const jobs = require('../services/indexJobs');
const sources = require('../services/learningSources');

// @desc    Create a new classroom
// @route   POST /api/classroom/create
// @access  Private/Instructor
exports.createClassroom = async (req, res) => {
  try {
    const { name, description } = req.body;

    let classCode = generateClassCode();
    let isUnique = false;

    while (!isUnique) {
      const existing = await Classroom.findOne({ classCode });
      if (!existing) isUnique = true;
      else classCode = generateClassCode();
    }

    const classroom = await Classroom.create({
      name,
      description,
      instructorId: req.user.id,
      classCode
    });

    res.status(201).json({ success: true, classroom });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Get all classes for an instructor
// @route   GET /api/classroom/instructor/my-classes
// @access  Private/Instructor
exports.getInstructorClasses = async (req, res) => {
  try {
    const classrooms = await Classroom.find({ instructorId: req.user.id });
    res.status(200).json({ success: true, classrooms });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Student joins a classroom
// @route   POST /api/classroom/join
// @access  Private/Student
exports.joinClassroom = async (req, res) => {
  try {
    const { classCode } = req.body;

    // Check if user is a student
    if (req.user.role !== 'student') {
      return res.status(403).json({ success: false, message: 'Only students can join classrooms.' });
    }

    let classroom = await Classroom.findOne({ classCode });

    if (!classroom) {
      return res.status(404).json({ success: false, error: 'INVALID_CLASS_CODE', message: 'No classroom found with this code.' });
    }

    if (classroom.students.includes(req.user.id)) {
      return res.status(400).json({ success: false, error: 'ALREADY_JOINED', message: 'You are already a member of this classroom.' });
    }

    classroom.students.push(req.user.id);
    await classroom.save();

    // Populate for the frontend
    await classroom.populate('instructorId', 'name');
    await classroom.populate({
      path: 'quizzes',
      match: { isPublished: true },
      select: studentQuizFields
    });

    res.status(200).json({ success: true, classroom });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Get classroom by ID
// @route   GET /api/classroom/:classroomId
// @access  Private
exports.getClassroomById = async (req, res) => {
  try {
    const classroom = req.classroom;
    await classroom.populate('videos');
    if (req.isClassOwner) {
      await classroom.populate('students', 'name email avatar');
      await classroom.populate('quizzes');
    } else {
      await classroom.populate({
        path: 'quizzes',
        match: { isPublished: true, classroomId: classroom._id },
        select: studentQuizFields
      });
      const studentView = classroom.toObject();
      delete studentView.students;
      return res.status(200).json({ success: true, classroom: studentView });
    }
    res.status(200).json({ success: true, classroom });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Add video to classroom
// @route   POST /api/classroom/:classroomId/video
// @access  Private/Instructor
exports.addVideoToClassroom = async (req, res) => {
  try {
    const { youtubeUrl } = req.body;
    const classroomId = req.params.classroomId;

    let transcriptData = await fetchTranscript(youtubeUrl);

    const video = await Video.create({
      youtubeUrl,
      youtubeVideoId: transcriptData.videoId,
      title: transcriptData.title || 'Classroom Video',
      thumbnail: `https://img.youtube.com/vi/${transcriptData.videoId}/default.jpg`,
      transcript: await ai.processTranscript(transcriptData),
      uploadedBy: req.user.id,
      classroomId,
      mode: 'college'
    });

    const classroom = req.classroom;
    await sources.register(video);
    await jobs.schedule(video);
    classroom.videos.push(video._id);
    await classroom.save();

    res.status(200).json({ success: true, video });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Verify/edit transcript
// @route   PUT /api/classroom/:classroomId/video/:videoId/transcript
// @access  Private/Instructor
exports.verifyTranscript = async (req, res) => {
  try {
    const { segments, verified } = req.body;
    const { videoId } = req.params;

    const video = await Video.findOne({ _id: videoId, classroomId: req.classroom._id });
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    // Combine segments into raw text
    video.transcript.segments = segments;
    video.transcript.raw = segments.map(s => s.text).join(' ');
    video.transcriptVerified = verified !== undefined ? verified : true;
    video.indexRef = undefined;
    video.summary = undefined;
    await video.save();
    await jobs.schedule(video);

    res.status(200).json({ success: true, video });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Generate quiz for classroom
// @route   POST /api/classroom/:classroomId/generate-quiz
// @access  Private/Instructor
exports.generateClassroomQuiz = async (req, res) => {
  try {
    const { videoId } = req.body;
    const { classroomId } = req.params;

    if (typeof videoId !== 'string' || !/^[a-f\d]{24}$/i.test(videoId)) {
      return res.status(400).json({ success: false, message: 'Invalid video ID' });
    }
    const video = await Video.findOne({ _id: videoId, classroomId: req.classroom._id });
    if (!video) return res.status(404).json({ success: false, message: 'Video not found' });

    const assessment = await build(select(video, req.body.selection), req.body);
    const quiz = await Quiz.create({
      title: video.title + ' Quiz', ...assessment,
      videoId: video._id,
      classroomId,
      createdBy: req.user.id,
      mode: 'college',
      isPublished: false
    });

    const classroom = req.classroom;
    classroom.quizzes.push(quiz._id);
    await classroom.save();

    res.status(200).json({ success: true, quiz });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Publish quiz
// @route   PUT /api/classroom/:classroomId/quiz/:quizId/publish
// @access  Private/Instructor
exports.publishQuiz = async (req, res) => {
  try {
    const { timeLimit } = req.body;
    const { quizId } = req.params;

    const quiz = await Quiz.findOne({ _id: quizId, classroomId: req.classroom._id });
    if (!quiz) return res.status(404).json({ success: false, message: 'Quiz not found' });

    if (quiz.isPublished) return res.status(409).json({ message: 'Already published.' });
    quiz.isPublished = true;
    quiz.publishedAt = new Date();
    if (timeLimit !== undefined) {
      if (!Number.isInteger(timeLimit) || timeLimit < (quiz.format === 'exam' ? 1 : 0) || timeLimit > 180)
        return res.status(400).json({ message: 'Invalid duration.' });
      quiz.timeLimit = timeLimit;
    }

    await quiz.save();
    res.status(200).json({ success: true, quiz });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Get all classes for a student
// @route   GET /api/classroom/student/my-classes
// @access  Private/Student
exports.getStudentClasses = async (req, res) => {
  try {
    const classrooms = await Classroom.find({ students: req.user.id })
      .populate('instructorId', 'name')
      .populate('videos', 'title thumbnail youtubeVideoId')
      .populate({
        path: 'quizzes',
        match: { isPublished: true },
        select: studentQuizFields // Hide answers
      });
    res.status(200).json({ success: true, classrooms });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Get published quizzes for a class (Student view)
// @route   GET /api/classroom/:classroomId/quizzes
// @access  Private
exports.getClassroomQuizzes = async (req, res) => {
  try {
    const quizzes = await Quiz.find({ classroomId: req.params.classroomId, isPublished: true })
      .select(studentQuizFields);
    res.status(200).json({ success: true, quizzes });
  } catch (error) {
    return ai.fail(res, error);
  }
};

// @desc    Get classroom analytics
// @route   GET /api/classroom/:classroomId/analytics
// @access  Private/Instructor
exports.getClassroomAnalytics = async (req, res) => {
  try {
    const room = req.classroom;
    const Attempt = require('../models/QuizAttempt');
    const [students, quizzes] = await Promise.all([
      User.find({ _id: { $in: room.students } }).select('name').lean(),
      Quiz.find({ classroomId: room._id, isPublished: true }).select('title').sort({ publishedAt: 1 }).lean()
    ]);
    const attempts = await Attempt.find({
      classroomId: room._id, status: 'completed', studentId: { $in: room.students },
      quizId: { $in: quizzes.map(q => q._id) }
    }).select('studentId quizId totalScore').sort({ completedAt: -1 }).lean();
    const unique = new Map();
    for (const a of attempts) {
      const key = a.studentId + ':' + a.quizId;
      if (!unique.has(key)) unique.set(key, a);
    }
    const rows = [...unique.values()];
    const average = values => values.length
      ? Math.round(values.reduce((n, a) => n + a.totalScore, 0) / values.length) : null;
    function breakdown(items, field) {
      const groups = new Map();
      for (const a of rows) {
        const key = String(a[field]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(a);
      }
      return items.map(item => {
        const group = groups.get(String(item._id)) || [];
        return { id: item._id, name: item.name || item.title, count: group.length, average: average(group) };
      });
    }
    const possible = students.length * quizzes.length;
    res.json({ success: true, analytics: {
      className: room.name, totalStudents: students.length, totalQuizzes: quizzes.length,
      averageClassScore: average(rows), completionRate: possible ? Math.round(100 * rows.length / possible) : null,
      studentPerformance: breakdown(students, 'studentId'), assessments: breakdown(quizzes, 'quizId')
    } });
  } catch (error) {
    return ai.fail(res, error);
  }
};
