const axios = require('axios');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('dotenv');
const { parseTranscriptSegments } = require('./transcriptService');
const cache = require('./cache');
const { createHash } = require('node:crypto');
const { createInterface } = require('node:readline');
const httpAgent = new (require('node:http').Agent)({ keepAlive: true, maxSockets: 32 });
const httpsAgent = new (require('node:https').Agent)({ keepAlive: true, maxSockets: 32 });
const { SelectionError } = require('./selection');

class AIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function serviceToken() {
  if (process.env.AI_SERVICE_TOKEN) return process.env.AI_SERVICE_TOKEN;
  // Local development shares only the internal token with the sibling service.
  const file = path.join(__dirname, '../../ai-service/.env');
  return fs.existsSync(file) && parse(fs.readFileSync(file)).AI_SERVICE_TOKEN;
}

async function request(route, data, onPreview) {
  const token = serviceToken();
  if (!token) throw new AIError(503, 'AI service is not configured.');
  try {
    const response = await axios({
      url: '/ai/' + route,
      httpAgent, httpsAgent,
      responseType: onPreview ? 'stream' : 'json',
      params: onPreview ? { stream: true } : undefined,
      baseURL: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
      headers: { Authorization: 'Bearer ' + token, ...(Buffer.isBuffer(data) && { 'Content-Type': 'application/pdf' }) },
      method: data ? 'POST' : 'GET', data,
      timeout: Number(process.env.AI_CLIENT_TIMEOUT_MS) || 130000,
      maxRedirects: 0
    });
    if (onPreview) {
      const lines = createInterface({ input: response.data, crlfDelay: Infinity });
      try {
        for await (const line of lines) {
          const event = JSON.parse(line);
          if (event.result) return event.result;
          if (typeof event.preview === 'string') onPreview(event.preview);
          if (event.error) break;
        }
      } finally {
        lines.close();
        response.data.destroy();
      }
      throw new AIError(502, 'Chat interrupted. Please try again.');
    }
    return response.data;
  } catch (error) {
    if (error instanceof AIError) throw error;
    if (onPreview) error.response?.data?.destroy?.();
    if (error.response?.status === 409) throw new AIError(409, 'Index needs refreshing.');
    const status = error.response?.status;
    if (route === 'pdf/extract' && status === 422) throw new AIError(422, error.response.data.detail);
    if (status === 504 || error.code === 'ECONNABORTED') throw new AIError(504, 'AI processing timed out.');
    if (status === 422 || status === 413) throw new AIError(status, 'Check the transcript size and request fields.');
    if (status === 502) throw new AIError(502, 'AI returned an invalid response. Please retry.');
    throw new AIError(503, 'AI service unavailable. Check service and provider configuration.');
  }
}

function source(transcript) {
  const rows = transcript?.segments?.length ? transcript.segments :
    parseTranscriptSegments(transcript?.raw || transcript?.timestampedTranscript || '');
  const segments = rows.filter(s => s.text?.trim()).map(s => ({
    text: s.text, pageNumber: s.pageNumber, startTime: s.startTime ?? 0, endTime: s.endTime ?? s.startTime ?? 0
  }));
  if (!segments.length) throw new AIError(400, 'Transcript not available.');
  return { segments };
}

function time(seconds) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)]
    .map(n => String(n).padStart(2, '0')).join(':');
}

function citation(video, evidence) {
  if (!evidence) return null;
  if (evidence.pageNumber) return { evidence: evidence.text, pageNumber: evidence.pageNumber };
  return {
    evidence: evidence.text,
    timestampRange: time(evidence.startTime) + ' - ' + time(evidence.endTime),
    youtubeVideoTitle: video.title
  };
}

exports.health = () => request('health');
exports.extractPdf = data => request('pdf/extract', data);
function scope(video) {
  return {
    sourceId: String(video._id),
    selectionKey: video.selectionKey,
    access: video.classroomId ? 'class:' + video.classroomId : 'user:' + video.uploadedBy
  };
}
exports.removeSource = async video => {
  await cache.clearSource(video._id);
  return request('sources/remove', scope(video));
};

function key(video, kind, payload) {
  const hash = createHash('sha256').update(JSON.stringify([scope(video), payload])).digest('hex');
  return 'edu:v1:' + video._id + ':' + kind + ':' + hash;
}

function prepare(video, payload, refresh) {
  return cache.remember(key(video, 'index', payload), async () => {
    const ref = await request('sources/index', { ...payload, scope: scope(video) });
    if (!ref?.revision || !ref.count) throw new AIError(502, 'Index unavailable.');
    return ref;
  }, refresh);
}

exports.index = video => prepare(video, source(video.transcript));
exports.processTranscript = transcript => request('transcript/process', source(transcript));

exports.answer = async (video, question, messages = [], options = {}) => {
  const chat = question !== undefined;
  if (chat && (typeof question !== 'string' || !question.trim())) {
    throw new AIError(400, 'A question is required.');
  }
  let result;
  if (chat) {
    const body = {
      scope: scope(video), question: question.trim(),
      history: messages.slice(-12).map(m => ({
        role: m.role, content: (m.content || m.mainAnswer || m.shortAnswer || '').slice(0, 12000)
      }))
    };
    const ask = async refresh => {
      let reference = video.indexRef;
      if (refresh || !reference?.revision) {
        const loaded = video.transcript?.segments?.length ? video : await options.loadSource?.();
        if (!loaded) throw new AIError(404, 'Source unavailable.');
        reference = await prepare(loaded, source(loaded.transcript), refresh);
        if (!loaded.selectionKey) await options.saveReference?.(loaded, reference);
      }
      return request('chat', { ...body, reference }, options.onPreview);
    };
    try {
      result = await ask(false);
    } catch (error) {
      if (error.status !== 409) throw error;
      result = await ask(true);
    }
  } else {
    const payload = source(video.transcript);
    result = await cache.remember(key(video, 'summary', payload), async () => {
      const summary = await request('summary/generate', payload);
      if (!summary?.text?.trim() || !summary.evidence) throw new AIError(502, 'Invalid AI answer.');
      return summary;
    }, options.refresh);
  }
  if (!result?.text?.trim()) throw new AIError(502, 'Invalid AI answer.');
  return { text: result.text, evidence: result.evidence, citation: citation(video, result.evidence) };
};

exports.generateQuiz = async (video, count, difficulty) => {
  const data = await request('quiz/generate', { ...source(video.transcript), count, difficulty });
  if (!Array.isArray(data?.mcqs) || !data.mcqs.length || data.mcqs.length !== Number(count)) {
    throw new AIError(502, 'Invalid AI quiz.');
  }
  return data.mcqs.map(q => ({
    question: q.question,
    options: q.options.map((text, index) => ({ text, label: 'ABCD'[index] })),
    correctAnswer: q.correctAnswer, explanation: q.explanation, difficulty,
    exacttimestamp: citation(video, q.evidence).timestampRange,
    youtubevideotitle: video.title,
    sourceTimestamp: {
      pageNumber: q.evidence.pageNumber,
      startTime: q.evidence.startTime, endTime: q.evidence.endTime,
      transcriptExcerpt: q.evidence.text
    }
  }));
};

exports.fail = (res, error) => {
  if (error instanceof SelectionError) return res.status(400).json({ success: false, message: error.message });
  const known = error instanceof AIError;
  return res.status(known ? error.status : 500).json({
    success: false, message: known ? error.message : 'Unable to process this request.'
  });
};
