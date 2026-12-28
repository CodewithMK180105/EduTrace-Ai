// Explicit live test. Never use the legacy credentials or a user's PDF.
require('../config/environment');
const { randomBytes } = require('node:crypto');
const PDFDocument = require('pdfkit');
const { once } = require('node:events');
const storage = require('../services/imagekit');

async function test() {
  const doc = new PDFDocument();
  const chunks = [];
  doc.on('data', data => chunks.push(data));
  doc.text('Temporary EduTrace document storage check.');
  doc.end();
  await once(doc, 'end');
  const bytes = Buffer.concat(chunks);
  const file = await storage.upload(randomBytes(12).toString('hex'), bytes);
  try {
    const received = await storage.download(file.filePath);
    if (!received.equals(bytes)) throw new Error('Unexpected PDF contents');
    console.log('Private ImageKit upload and signed PDF download verified.');
  } finally {
    await storage.remove(file.fileId);
    console.log('Temporary ImageKit document deleted.');
  }
}

test().catch(err => {
  console.error('ImageKit check failed:', err.name, err.status || err.response?.status || '');
  process.exitCode = 1;
});
