const { randomUUID } = require('node:crypto');
const Redis = require('ioredis');
const { Queue, Worker } = require('bullmq');
const Video = require('../models/Video');
const cache = require('./cache');
const ai = require('./aiClient');

const waiting = new Map();
const running = new Map();
let redis, queue, worker, workerConnection;
const name = 'edutrace-index-v1';
const concurrency = 2;

async function processJob({ id, version }) {
  const filter = { _id: id, indexVersion: version };
  const video = await Video.findOne(filter);
  if (!video) return;
  try {
    const ref = await ai.index(video);
    const result = await Video.updateOne(filter, { $set: { indexState: 'ready', indexRef: ref } });
    if (!result.matchedCount && !await Video.exists({ _id: id })) await ai.removeSource(video);
  } catch (error) {
    await Video.updateOne(filter, { $set: { indexState: 'failed' } });
    throw error;
  }
}

function drain() {
  for (const [id, job] of waiting) {
    if (running.size >= concurrency) break;
    if (running.has(id)) continue;
    waiting.delete(id);
    const task = processJob(job).catch(() => {
      console.warn('Background indexing failed. Chat can retry on demand.');
    }).finally(() => { running.delete(id); drain(); });
    running.set(id, task);
  }
}

exports.start = () => {
  if (!process.env.EDUTRACE_REDIS_URL || redis) return;
  redis = new Redis(process.env.EDUTRACE_REDIS_URL, {
    maxRetriesPerRequest: 1, enableOfflineQueue: false, commandTimeout: 1500
  });
  redis.on('error', () => {}); // Fall back to the local queue while disconnected.
  cache.useRedis(redis);
  redis.once('ready', () => {
    queue = new Queue(name, { connection: redis });
    workerConnection = redis.duplicate({ maxRetriesPerRequest: null, enableOfflineQueue: true, commandTimeout: undefined });
    workerConnection.on('error', () => {});
    worker = new Worker(name, job => processJob(job.data), {
      connection: workerConnection,
      concurrency
    });
    for (const client of [queue, worker]) client.on('error', () => {});
    worker.on('failed', () => console.warn('An indexing job failed.'));
  });
};

exports.ready = () => Boolean(queue && redis.status === 'ready');

exports.stop = async () => {
  await worker?.close();
  await queue?.close();
  workerConnection?.disconnect();
  redis?.disconnect();
  cache.useRedis(null);
};

// Queue identifiers only. A replaced or deleted source invalidates old jobs.
exports.schedule = async video => {
  if (!Video.db.readyState) return;
  const id = String(video._id);
  const version = randomUUID();
  const updated = await Video.updateOne({ _id: id }, {
    $set: { indexVersion: version, indexState: 'queued' }, $unset: { indexRef: 1 }
  });
  if (!updated.matchedCount) return;
  if (queue && redis.status === 'ready') {
    try {
      await queue.add('embed', { id, version }, {
        jobId: version, attempts: 3, backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: true, removeOnFail: 50
      });
      return;
    } catch { /* process locally when the queue is unavailable */ }
  }
  waiting.set(id, { id, version });
  setImmediate(drain);
};

exports.cancelLocal = async id => {
  waiting.delete(String(id));
  await running.get(String(id));
};
