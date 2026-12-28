const LearningSource = require('../models/LearningSource');
const Video = require('../models/Video');

async function register(video) {
  if (!video.uploadedBy || (video.mode === 'college' && !video.classroomId)) {
    throw new Error('Video has no valid access scope');
  }
  const fields = {
    sourceType: video.sourceType || 'youtube', videoId: video._id, title: video.title || 'YouTube Video',
    ownerId: video.uploadedBy, classroomId: video.classroomId || null
  };
  await LearningSource.updateOne({ _id: video._id }, { $set: fields },
    { upsert: true, runValidators: true });
}

async function backfill() {
  let count = 0;
  for await (const video of Video.find().select('title uploadedBy classroomId mode sourceType').cursor()) {
    await register(video);
    count++;
  }
  return count;
}

module.exports = { register, backfill };
