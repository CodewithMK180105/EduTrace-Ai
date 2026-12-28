const { createHash } = require('node:crypto');

class SelectionError extends Error {}

function select(source, selection) {
  const all = source.transcript?.segments || [];
  if (selection == null) return source;
  if (typeof selection !== 'object' || Array.isArray(selection)) throw new SelectionError('Invalid selection.');
  let rows;
  if (source.sourceType === 'pdf') {
    const { pages, passage } = selection;
    if (!Array.isArray(pages) || !pages.length || pages.length > source.pageCount ||
        pages.some(n => !Number.isInteger(n) || n < 1 || n > source.pageCount)) {
      throw new SelectionError('Select valid PDF pages.');
    }
    rows = all.filter(row => pages.includes(row.pageNumber));
    if (passage !== undefined) {
      if (pages.length !== 1 || typeof passage !== 'string' || !passage.trim() ||
          !rows[0]?.text.includes(passage)) {
        throw new SelectionError('Highlight text on the selected PDF page.');
      }
      rows = [{ pageNumber: pages[0], text: passage.trim(), startTime: 0, endTime: 0 }];
    }
  } else {
    const { start, end } = selection;
    const limit = Math.max(...all.map(row => row.endTime));
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 ||
        end <= start || end > Math.ceil(limit)) {
      throw new SelectionError('Choose a valid interval inside the transcript.');
    }
    rows = all.filter(row => row.startTime >= start && row.startTime < end && row.endTime <= end);
  }
  if (!rows.some(row => row.text?.trim())) {
    throw new SelectionError('No complete captions or readable text in this selection. Expand the range.');
  }
  return {
    _id: source._id, title: source.title, sourceType: source.sourceType,
    uploadedBy: source.uploadedBy, classroomId: source.classroomId, mode: source.mode,
    transcript: { segments: rows },
    selectionKey: createHash('sha256').update(JSON.stringify(rows)).digest('hex')
  };
}

module.exports = { select, SelectionError };
