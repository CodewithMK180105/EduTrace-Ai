const { test } = require('node:test');
const assert = require('node:assert/strict');
const { select, SelectionError } = require('../services/selection');
const { fetchTranscript } = require('../services/transcriptService');

const rows = ['A', 'B', 'C'].map((text, i) => ({ startTime: i * 10, endTime: i * 10 + 10, text }));
const video = { transcript: { segments: rows } };
const pdf = {
  sourceType: 'pdf', pageCount: 3,
  transcript: { segments: rows.map((row, i) => ({ pageNumber: i + 1, text: 'Page ' + row.text })) }
};

test('video scope excludes partial captions and rejects invalid intervals', () => {
  const scoped = select(video, { start: 9, end: 21 });
  assert.deepEqual(scoped.transcript.segments, [rows[1]]);
  for (const [start, end] of [[0, 31], [-1, 20], [0, 1], [20, 10], [0, '10']]) {
    assert.throws(() => select(video, { start, end }), SelectionError);
  }
});

test('selected pages preserve order and exact passages cannot be forged', () => {
  const selected = select(pdf, { pages: [3, 1] });
  assert.deepEqual(selected.transcript.segments.map(s => s.text), ['Page A', 'Page C']);
  const highlighted = select(pdf, { pages: [2], passage: 'B' });
  assert.deepEqual(highlighted.transcript.segments.map(s => s.text), ['B']);
  assert.notEqual(highlighted.selectionKey, selected.selectionKey);
  for (const selection of [{ pages: [0] }, { pages: [4] }, { pages: [1], passage: 'Page B' },
    { pages: [1, 2], passage: 'Page A' }, { pages: [] }]) {
    assert.throws(() => select(pdf, selection), SelectionError);
  }
});

test('legacy SerpApi credentials are ignored', async t => {
  delete process.env.EDUTRACE_SERPAPI_KEY;
  process.env.SERPAPI_KEY = 'legacy-fixture';
  t.mock.method(console, 'error', () => {});
  const request = t.mock.method(require('axios'), 'get', async () => null);
  await assert.rejects(fetchTranscript('https://youtu.be/fixture0001'), /EDUTRACE_SERPAPI_KEY/);
  assert.equal(request.mock.callCount(), 0);
});


test('only the fresh SerpApi key is used and caption milliseconds are converted', async t => {
  process.env.EDUTRACE_SERPAPI_KEY = 'new-fixture';
  const request = t.mock.method(require('axios'), 'get', async () => ({
    data: { transcript: [{ start_ms: 1250, end_ms: 8200, snippet: 'Intro' }] }
  }));
  const result = await fetchTranscript('https://www.youtube.com/watch?v=fixture0002');
  assert.deepEqual(result.segments, [{ startTime: 1.25, endTime: 8.2, text: 'Intro' }]);
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(request.mock.calls[0].arguments[1].params, {
    engine: 'youtube_video_transcript', v: 'fixture0002', api_key: 'new-fixture'
  });
});

test('start-only SerpApi captions use the next start and preserve the final cue', async t => {
  process.env.EDUTRACE_SERPAPI_KEY = 'fresh-fixture';
  t.mock.method(require('axios'), 'get', async () => ({
    data: { transcript: [{ start_ms: 510, snippet: 'First' }, { start_ms: 3123, snippet: 'Last' }] }
  }));
  const { segments } = await fetchTranscript('https://youtu.be/fixture0003');
  assert.deepEqual(segments.map(s => [s.startTime, s.endTime]), [[0.51, 3.123], [3.123, 3.123]]);
});
