const fs = require('node:fs/promises');
const path = require('node:path');

function location(id) {
  if (!/^[a-f0-9]{24}$/.test(String(id))) throw new Error('Invalid document identifier');
  return path.resolve(process.env.EDUTRACE_FILE_DIR || path.join(__dirname, '../.local/documents'), id + '.pdf');
}

const imagekit = require("./imagekit");

async function putLocal(id, data) {
  const file = location(id);
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const handle = await fs.open(file, 'wx', 0o600);
  try {
    await handle.writeFile(data);
  } catch (err) {
    await handle.close();
    await fs.rm(file, { force: true });
    throw err;
  }
  await handle.close();
};
exports.pathFor = location;
exports.put = async (doc, data) => {
  if (process.env.EDUTRACE_FILE_STORAGE === 'local') {
    await putLocal(doc._id, data);
    doc.fileStorage = 'private';
  } else {
    doc.imagekitFile = await imagekit.upload(doc._id, data);
    doc.fileStorage = 'imagekit';
  }
};

exports.remove = async doc => {
  if (doc.fileStorage === 'private') return fs.rm(location(doc._id), { force: true });
  if (doc.fileStorage === 'imagekit') {
    const file = await doc.constructor.findById(doc._id).select('+imagekitFile').lean();
    if (!file?.imagekitFile?.fileId) throw new Error('Missing remote file ID');
    await imagekit.remove(file.imagekitFile.fileId);
  }
};

exports.rollback = async doc => {
  if (doc.fileStorage === 'imagekit') return imagekit.remove(doc.imagekitFile.fileId);
  return exports.remove(doc);
};
