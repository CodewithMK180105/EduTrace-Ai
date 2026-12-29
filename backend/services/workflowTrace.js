const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const traces = new AsyncLocalStorage();

// Request IDs are server-generated. Never log paths, query strings, headers,
// exception messages, model payloads or database identifiers here.
exports.trace = operation => (req, res, next) => {
  const id = randomUUID();
  const started = performance.now();
  res.setHeader('X-Study-Trace', id);
  if (process.env.EDUTRACE_WORKFLOW_TRACE === '1') {
    res.once('close', () => {
      console.info(JSON.stringify({ event: 'study_request', trace: id, operation,
        status: res.writableFinished ? res.statusCode : 499,
        durationMs: Math.round(performance.now() - started) }));
    });
  }
  return traces.run(id, next);
};

exports.headers = () => {
  const trace = traces.getStore();
  return trace ? { 'X-Study-Trace': trace } : {};
};
