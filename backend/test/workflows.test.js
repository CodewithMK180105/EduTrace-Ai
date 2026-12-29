const test = require('node:test');
const assert = require('node:assert/strict');
const workflows = require('../controllers/workflows');

const videoId = 'a'.repeat(24);
const goal = { requestId: 'session-123', videoId, steps: ['assess', 'evaluate'] };

test('reject malformed or unauthorized workflow sequences before accessing storage', async () => {
  for (const patch of [
    { steps: ['explain', 'summarize', 'assess', 'evaluate', 'revise', 'recommend', 'extra'] },
    { question: 'a'.repeat(4001), steps: ['explain'] }, { short: 11 },
    { requestId: '' }, { steps: [] }, { steps: ['assess', 'assess'] },
    { steps: ['evaluate', 'assess'] }, { steps: ['revise'] }, { steps: ['explain'] },
    { steps: ['assess', 'publish'] }, { count: 26 }, { quizId: videoId },
    { selection: { pages: [1], owner: 'someone else' } },
    { videoId: null, quizId: videoId, steps: ['assess'] }
  ]) {
    let status;
    const res = { status(code) { status = code; return this; }, json(body) { return body; } };
    const result = await workflows.create({ body: { ...goal, ...patch } }, res);
    assert.equal(status, 400, JSON.stringify(patch));
    assert.equal(result.success, false);
  }
});
