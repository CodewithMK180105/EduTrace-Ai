const Video = require('../models/Video');
const sources = require('../services/learningSources');
const ai = require('../services/aiClient');
const files = require('../services/files');
const jobs = require('../services/indexJobs');

exports.upload = async (req, res) => {
  if (!Buffer.isBuffer(req.body) || req.body.subarray(0, 5).toString() !== '%PDF-') {
    return res.status(400).json({ success: false, message: 'Upload a valid PDF file.' });
  }
  try {
    const { pages, chapters } = await ai.extractPdf(req.body);
    const title = String(req.query.title || 'Document').trim().slice(0, 160) || 'Document';
    const segments = pages.map((text, index) => ({
      text, pageNumber: index + 1, startTime: 0, endTime: 0
    }));
    const video = new Video({
      title, sourceType: 'pdf', mode: 'personal', uploadedBy: req.user.id,
      transcript: { segments }, pageCount: pages.length, chapters
    });
    try {
      await files.put(video, req.body);
    } catch {
      return res.status(503).json({ success: false, message: 'Private file storage unavailable. Check ImageKit settings.' });
    }
    try {
      await video.save();
      await sources.register(video);
    } catch (error) {
      await Video.deleteOne({ _id: video._id, uploadedBy: req.user.id });
      await files.rollback(video);
      throw error;
    }
    await jobs.schedule(video);
    res.status(201).json({ success: true, source: { _id: video._id, title, pageCount: pages.length } });
  } catch (error) {
    return ai.fail(res, error);
  }
};

exports.file = async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.sendStatus(404);
  const doc = await Video.findOne({
    _id: req.params.id, sourceType: 'pdf', uploadedBy: req.user.id, mode: 'personal'
  }).select('fileStorage +pdfFile +imagekitFile');
  if (!doc) return res.sendStatus(404);
  res.set({ 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline; filename="lecture.pdf"' });
  if (doc.fileStorage === 'imagekit') {
    try {
      return res.type('application/pdf').send(await require('../services/imagekit').download(doc.imagekitFile.filePath));
    } catch {
      return res.status(503).json({ message: 'Unable to retrieve the private document.' });
    }
  }
  if (doc.fileStorage === 'private') {
    return res.sendFile(files.pathFor(doc._id), { cacheControl: false, dotfiles: 'allow' });
  }
  if (!doc.pdfFile) return res.sendStatus(404);
  res.type('application/pdf').send(Buffer.from(doc.pdfFile));
};
