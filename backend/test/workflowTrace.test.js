const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { trace, headers } = require('../services/workflowTrace');

test('concurrent requests have distinct trace IDs without request data', async t => {
  const before = process.env.EDUTRACE_WORKFLOW_TRACE;
  process.env.EDUTRACE_WORKFLOW_TRACE = '1';
  t.after(() => {
    if (before === undefined) delete process.env.EDUTRACE_WORKFLOW_TRACE;
    else process.env.EDUTRACE_WORKFLOW_TRACE = before;
  });
  const events = [];
  t.mock.method(console, 'info', line => events.push(JSON.parse(line)));
  async function exercise() {
    const res = new EventEmitter();
    let id;
    res.setHeader = (_, value) => { id = value; };
    res.writableFinished = true;
    res.statusCode = 200;
    await trace('resume')({ body: { question: 'private' }, url: '/private' }, res, async () => {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(headers()['X-Study-Trace'], id);
      res.emit('close');
    });
  }
  await Promise.all([exercise(), exercise()]);
  assert.deepEqual(headers(), {});
  assert.equal(events.length, 2);
  assert.notEqual(events[0].trace, events[1].trace);
  assert.deepEqual(Object.keys(events[0]).sort(), ['durationMs','event','operation','status','trace']);
  assert.doesNotMatch(JSON.stringify(events), /private/);
});
