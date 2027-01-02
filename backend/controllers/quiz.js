const Quiz = require('../models/Quiz');
const QuizAttempt = require('../models/QuizAttempt');
const User = require('../models/User');
const Classroom = require('../models/Classroom');
const PDFDocument = require('pdfkit');
const assessment = require('../services/assessment');
const ai = require('../services/aiClient');

async function attemptHistory(studentId) {
    const classes = await Classroom.find({ students: studentId }).select('name').lean();
    const names = new Map(classes.map(room => [String(room._id), room.name]));
    const rows = await QuizAttempt.find({ studentId, status: 'completed' })
      .sort({ completedAt: -1, _id: -1 })
      .select('quizId completedAt totalScore coinsEarned saqAnswers.uncertain saqAnswers.review.at')
      .populate({
        path: 'quizId',
        match: { isPublished: true, $or: [
          { classroomId: null, createdBy: studentId, mode: { $ne: 'college' } },
          { classroomId: { $in: classes.map(room => room._id) } }
        ] },
        select: 'title classroomId difficulty format totalMCQs totalSAQs'
      }).lean();
    const attempts = rows.filter(row => row.quizId).map(row => {
      const quiz = row.quizId;
      return {
        attemptId: row._id, quizId: quiz._id, title: quiz.title,
        classroom: quiz.classroomId ? names.get(String(quiz.classroomId)) : null,
        completedAt: row.completedAt, totalScore: row.totalScore, coinsEarned: row.coinsEarned,
        difficulty: quiz.difficulty, format: quiz.format,
        questions: (quiz.totalMCQs || 0) + (quiz.totalSAQs || 0),
        provisional: Boolean(quiz.classroomId && row.saqAnswers?.some(a => a.uncertain && !a.review?.at))
      };
    });
    return attempts;
}
exports.attemptHistory = attemptHistory;

exports.history = async (req, res) => {
  try {
    const attempts = await attemptHistory(req.user.id);
    res.set('Cache-Control', 'private, no-store').json({ success: true, attempts });
  } catch (error) {
    return ai.fail(res, error);
  }
};

function deadline(quiz, attempt) {
  return quiz.timeLimit ? new Date(+new Date(attempt.startedAt) + quiz.timeLimit * 60000) : null;
}

// Keep the balance, running average and retry marker in one atomic user update.
// A later instructor revision adjusts only the score contribution.
async function reward(attempt) {
  if (!attempt.gradeVersion) return;
  const path = 'assessmentLedger.' + attempt.id;
  const prior = '$' + path;
  const first = { $eq: [{ $type: prior }, 'missing'] };
  const count = { $add: ['$quizzesTaken', { $cond: [first, 1, 0] }] };
  const balance = field => ({ $max: [0, { $add: [field, { $cond: [first, attempt.coinsEarned, 0] }] }] });
  await User.updateOne({ _id: attempt.studentId, [path + '.version']: { $not: { $gte: attempt.gradeVersion } } },
    [{ $set: {
      [path]: { version: attempt.gradeVersion, score: attempt.totalScore },
      coins: balance('$coins'), totalCoinsEarned: balance('$totalCoinsEarned'),
      quizzesTaken: count,
      averageScore: { $divide: [{ $add: [{ $multiply: ['$averageScore', '$quizzesTaken'] },
        { $subtract: [attempt.totalScore, { $ifNull: [prior + '.score', 0] }] }] }, count] }
    } }], { updatePipeline: true });
}
exports.reward = reward;

// @desc    Start a quiz attempt
// @route   POST /api/quiz/:quizId/start
// @access  Private
exports.startQuizAttempt = async (req, res) => {
  try {
    const { quizId } = req.params;
    const quiz = req.quiz;

    // Check if user already has a completed attempt for this quiz
    const existingCompleted = await QuizAttempt.findOne({
      quizId,
      studentId: req.user.id,
      status: 'completed'
    });

    if (existingCompleted) {
      await reward(existingCompleted);
      return res.status(200).json({
        success: true,
        alreadyCompleted: true,
        attemptId: existingCompleted._id,
        message: 'You have already completed this quiz.'
      });
    }

    // Check for an existing in-progress attempt (resume it instead of creating a new one)
    let attempt = await QuizAttempt.findOne({
      quizId,
      studentId: req.user.id,
      status: 'in-progress'
    });

    if (!attempt) {
      const attemptKey = quiz.id + ':' + req.user.id;
      attempt = await QuizAttempt.findOneAndUpdate({ attemptKey },
        { $setOnInsert: { quizId, studentId: req.user.id, classroomId: quiz.classroomId } },
        { upsert: true, returnDocument: 'after' });
      if (attempt.status === 'completed') {
        await reward(attempt);
        return res.json({ success: true, alreadyCompleted: true, attemptId: attempt.id });
      }
    }

    // Remove correct answers from the quiz payload sent to student
    const safeQuiz = quiz.toObject();
    safeQuiz.mcqs.forEach(q => {
      delete q.correctAnswer;
      delete q.explanation;
      if (quiz.format === 'exam') delete q.sourceTimestamp;
    });
    safeQuiz.shortAnswerQuestions.forEach(q => {
      delete q.expectedAnswer;
      delete q.keywords;
      delete q.rubric;
      delete q.sourceTimestamp;
    });

    res.status(200).json({
      success: true,
      attempt: {
        attemptId: attempt._id,
        quiz: safeQuiz,
        startedAt: attempt.startedAt, deadline: deadline(quiz, attempt),
        serverTime: new Date(), draft: attempt.draft
      }
    });

  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

exports.saveDraft = async (req, res) => {
  try {
    const end = deadline(req.quiz, req.attempt);
    if (end && end <= new Date()) return res.status(409).json({ message: 'Time expired.' });
    const draft = assessment.answers(req.quiz, req.body);
    const saved = await QuizAttempt.updateOne({ _id: req.attempt._id, status: 'in-progress' }, { $set: { draft } });
    res.status(saved.matchedCount ? 200 : 409).json({ success: !!saved.matchedCount });
  } catch (error) { return ai.fail(res, error); }
};

exports.submitQuizAttempt = async (req, res) => {
  try {
    const { quiz, attempt } = req;
    const end = deadline(quiz, attempt);
    const expired = end && end <= new Date();
    const answers = assessment.answers(quiz, expired ? attempt.draft || {} : req.body);
    const scored = await assessment.score(quiz, answers);
    const completed = await QuizAttempt.findOneAndUpdate({ _id: attempt._id, status: 'in-progress' },
      { $set: { ...scored, status: 'completed', completedAt: new Date(), gradeVersion: 1 },
        $unset: { draft: 1 } }, { returnDocument: 'after' });
    if (!completed) return res.status(409).json({ message: 'Already submitted.' });
    await reward(completed);
    const { totalScore, mcqScore, coinsEarned } = completed;
    res.json({ success: true, result: { totalScore, mcqScore, coinsEarned,
      correctAnswers: mcqScore, incorrectAnswers: quiz.mcqs.length - mcqScore } });
  } catch (error) { return ai.fail(res, error); }
};

function writtenResults(quiz, attempt) {
  return quiz.shortAnswerQuestions.map(q => {
    const a = attempt.saqAnswers.find(row => String(row.questionId) === q.id);
    return { questionId: q.id, question: q.question, kind: q.kind, answer: a?.answer,
      sourceTimestamp: q.sourceTimestamp, score: a?.score || 0, maxMarks: q.maxMarks,
      criteria: q.rubric.map((c, i) => ({ description: c.description, marks: c.marks,
        feedback: a?.criteria[i]?.feedback, score: a?.criteria[i]?.score || 0 })),
      revision: a?.revision, uncertain: a?.uncertain, review: a?.review?.at ? a.review : null };
  });
}

// @desc    Get detailed quiz attempt results
// @route   GET /api/quiz/:quizId/results/:attemptId
// @access  Private
exports.getQuizResults = async (req, res) => {
  try {
    const { quiz, attempt } = req;

    await reward(attempt);
    // Get video information
    const Video = require('../models/Video');
    const video = await Video.findById(quiz.videoId, 'sourceType youtubeVideoId youtubeUrl').lean();

    const detailedResults = [];
    // Process all questions, including unanswered ones
    for (const question of quiz.mcqs) {
      const answer = attempt.mcqAnswers?.find(ans => ans.questionId && question._id && ans.questionId.toString() === question._id.toString());
      
      let selectedAnswer = null;
      let isCorrect = false;
      
      if (answer && answer.selectedAnswer) {
        selectedAnswer = answer.selectedAnswer;
        isCorrect = question.correctAnswer === selectedAnswer;
      } else {
        // Unanswered question
        selectedAnswer = 'No option selected';
        isCorrect = false;
      }

      detailedResults.push({
        questionId: question._id,
        question: question.question, options: question.options,
        selectedAnswer: selectedAnswer,
        correctAnswer: question.correctAnswer,
        isCorrect,
        explanation: question.explanation,
        sourceTimestamp: question.sourceTimestamp,
        exacttimestamp: question.exacttimestamp || '',
        youtubevideotitle: question.youtubevideotitle || '',
        confidence: question.confidence || 'Medium'
      });
    }

    res.status(200).json({ 
      success: true, 
      results: {
        title: quiz.title, completedAt: attempt.completedAt,
        totalScore: attempt.totalScore,
        mcqScore: attempt.mcqScore,
        coinsEarned: attempt.coinsEarned,
        correctAnswers: detailedResults.filter(r => r.isCorrect).length,
        incorrectAnswers: detailedResults.filter(r => !r.isCorrect).length,
        detailedResults, written: writtenResults(quiz, attempt), mcqMarks: quiz.mcqMarks,
        classroomId: quiz.classroomId, ...assessment.summary(quiz, attempt),
        videoId: video?._id,
        sourceType: video?.sourceType,
        youtubeVideoId: video?.youtubeVideoId,
        youtubeUrl: video?.youtubeUrl
      } 
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Download quiz results as PDF
// @route   GET /api/quiz/:quizId/download/:attemptId
// @access  Private
exports.downloadQuizPDF = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { quiz, attempt } = req;
    await reward(attempt);
    const user = await User.findById(attempt.studentId);

    const doc = new PDFDocument({ margin: 50 });
    const filename = `Assessment_Report_${attemptId}.pdf`;

    res.setHeader('Content-disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-type', 'application/pdf');

    doc.pipe(res);

    // Title
    doc.fontSize(24).font('Helvetica-Bold').text('Assessment Report', { align: 'center' });
    doc.moveDown();
    
    // Header Info
    doc.fontSize(12).font('Helvetica');
    doc.text(`Student: ${user.name}`);
    doc.text(`Email: ${user.email}`);
    doc.text(`Quiz: ${quiz.title}`);
    doc.text(`Date: ${new Date(attempt.completedAt).toLocaleString()}`);
    doc.text(`Difficulty: ${quiz.difficulty.toUpperCase()}`);
    doc.moveDown();

    // Score Summary
    doc.fontSize(16).font('Helvetica-Bold').text('Score Summary', { underline: true });
    doc.fontSize(14).font('Helvetica');
    const provisional = quiz.classroomId && attempt.saqAnswers.some(a => a.uncertain && !a.review?.at);
    doc.text((provisional ? 'Provisional score ' : 'Total score ') + attempt.totalScore + '%');
    const summary = assessment.summary(quiz, attempt);
    for (const s of summary.sections) doc.text(s.name + '   ' + s.score + ' / ' + s.max);
    doc.moveDown().fontSize(12).text('Topic accuracy');
    for (const t of summary.topics) doc.text(t.name + '   ' + Math.round(100 * t.score / t.max) + '%');
    function cite(source) {
      if (!source?.transcriptExcerpt) return;
      const ref = source.pageNumber ? 'Page ' + source.pageNumber : source.startTime + ' - ' + source.endTime + ' seconds';
      doc.font('Helvetica').fontSize(10).text(ref + ' | ' + source.transcriptExcerpt);
    }
    doc.text(`Coins Earned: ${attempt.coinsEarned}`);
    doc.moveDown(2);

    // Detailed Results
    doc.fontSize(16).font('Helvetica-Bold').text('Detailed Review', { underline: true });
    doc.moveDown();

    quiz.mcqs.forEach((q, idx) => {
      const studentAns = attempt.mcqAnswers.find(ans => ans.questionId.toString() === q._id.toString());
      const isCorrect = studentAns ? studentAns.selectedAnswer === q.correctAnswer : false;

      doc.fontSize(12).font('Helvetica-Bold').text(`${idx + 1}. ${q.question}`);
      doc.fontSize(10).font('Helvetica');
      
      q.options.forEach(opt => {
        let optText = `${opt.label}) ${opt.text}`;
        if (opt.label === q.correctAnswer) optText += ' [CORRECT]';
        if (studentAns && opt.label === studentAns.selectedAnswer) {
          optText += isCorrect ? ' (Your Answer - Correct)' : ' (Your Answer - Incorrect)';
        }
        doc.text(optText, { indent: 20 });
      });

      doc.fillColor(isCorrect ? '#2ecc71' : '#e74c3c');
      doc.text(isCorrect ? 'Correct' : `Incorrect (Correct: ${q.correctAnswer})`, { indent: 20 });
      doc.fillColor('#000000');
      
      doc.text('Marks ' + (isCorrect ? quiz.mcqMarks : 0) + ' / ' + quiz.mcqMarks);
      if (!isCorrect) doc.text('Review ' + (q.topic || 'the cited material') + ' before retrying.');
      cite(q.sourceTimestamp);
      if (q.explanation) {
        doc.font('Helvetica-Oblique').text(`Explanation: ${q.explanation}`, { indent: 20 });
      }
      doc.moveDown();
    });

    for (const q of writtenResults(quiz, attempt)) {
      doc.font('Helvetica-Bold').fontSize(12).text(q.kind + ' | ' + q.score + '/' + q.maxMarks + '   ' + q.question);
      doc.font('Helvetica').fontSize(10).text(q.answer || 'Unanswered');
      if (q.review) doc.text('Original AI breakdown');
      for (const c of q.criteria) doc.text(c.score + '/' + c.marks + '   ' + c.description + ' - ' + c.feedback);
      if (q.review) doc.text('Instructor final mark ' + q.score + ' - ' + q.review.feedback);
      else if (q.uncertain) doc.text(quiz.classroomId ? 'Pending instructor review' : 'Check this estimate against the source');
      doc.text('Revise   ' + q.revision);
      cite(q.sourceTimestamp);
      doc.moveDown();
    }
    doc.end();

  } catch (error) {
    console.error('[PDF Gen] Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// @desc    Generate PDF from screenshots
// @route   POST /api/quiz/:quizId/report-pdf/:attemptId
// @access  Private
exports.generateQuizImagePDF = async (req, res) => {
  try {
    const { attemptId } = req.params;
    const { images, continuous = false, videoTitle } = req.body; // Array of base64 images

    if (!images || !Array.isArray(images) || images.length === 0) {
      return res.status(400).json({ success: false, message: 'No images provided' });
    }

    const doc = new PDFDocument({ margin: 0 });
    // Dynamic filename with YouTube video title
    const cleanTitle = videoTitle ? videoTitle.replace(/[^a-zA-Z0-9\s]/g, '').replace(/\s+/g, '_') : 'Assessment';
    const filename = `${cleanTitle}_Assessment_Complete.pdf`;

    res.setHeader('Content-disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-type', 'application/pdf');

    doc.pipe(res);

    if (continuous) {
      // Place images continuously with page breaks but no gaps
      let currentY = 0;
      
      for (const base64Data of images) {
        const imgBuffer = Buffer.from(base64Data.split(',')[1], 'base64');
        
        // Calculate image dimensions to fit page width
        const pageWidth = doc.page.width;
        const img = doc.openImage(imgBuffer);
        
        // Calculate height to maintain aspect ratio
        const imgHeight = (img.height / img.width) * pageWidth;
        
        // Skip if image has no height
        if (imgHeight <= 0) {
          console.log('Skipping image with zero height');
          continue;
        }
        
        // If image doesn't fit on current page, start a new page
        if (currentY > 0 && currentY + imgHeight > doc.page.height) {
          doc.addPage();
          currentY = 0;
        }
        
        // Add image at current position (no gap)
        doc.image(imgBuffer, 0, currentY, {
          fit: [pageWidth, imgHeight],
          align: 'left',
          valign: 'top'
        });
        
        // Update current position for next image (no gap between images)
        currentY += imgHeight;
      }
    } else {
      // Original behavior - one image per page
      for (const base64Data of images) {
        const imgBuffer = Buffer.from(base64Data.split(',')[1], 'base64');
        
        doc.image(imgBuffer, {
          fit: [doc.page.width, doc.page.height],
          align: 'center',
          valign: 'top'
        });
        
        if (images.indexOf(base64Data) < images.length - 1) {
          doc.addPage();
        }
      }
    }

    doc.end();

  } catch (error) {
    console.error('[Image PDF Gen] Error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};
