const { createHash, randomUUID } = require('node:crypto');
const { Types } = require('mongoose');
const Flow = require('../models/StudyWorkflow');
const Quiz = require('../models/Quiz');
const Attempt = require('../models/QuizAttempt');
const { authorizedQuiz } = require('../middleware/access');
const { personalVideo } = require('./personal');
const { advise } = require('./agents');
const { reward } = require('./quiz');
const assessment = require('../services/assessment');
const ai = require('../services/aiClient');
const { select, SelectionError } = require('../services/selection');

class FlowError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function requireAccess(value) {
  if (!value) throw new FlowError(404, 'Study workflow or material unavailable.');
  return value;
}
function check(value, message = 'Invalid study plan.') {
  if (!value) throw new SelectionError(message);
}
const id = value => typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
const guidance = ['revise', 'recommend'];
const tools = ['explain', 'summarize'];

function plan(body) {
  const { requestId, question, steps, selection, quizId, videoId } = body;
  check(typeof requestId === 'string' && /^[\w-]{8,100}$/.test(requestId), 'Supply a stable requestId.');
  check(Array.isArray(steps) && steps.length && steps.length <= 6 && new Set(steps).size === steps.length);
  const existing = quizId != null;
  check(existing ? id(quizId) && videoId == null && selection == null : id(videoId));
  if (body.attemptId != null) check(existing && id(body.attemptId));
  if (body.goal != null) check(typeof body.goal === 'string' && body.goal.trim() && body.goal.length <= 4000);
  const actions = [...steps];
  if (!existing) {
    while (tools.includes(actions[0])) actions.shift();
    if (actions.length) check(actions.shift() === 'assess');
  }
  if (actions[0] === 'evaluate') actions.shift();
  check(actions.every(step => guidance.includes(step)));
  if (steps.includes('explain')) check(typeof question === 'string' && question.trim() && question.length <= 4000);
  const settings = {};
  if (steps.includes('assess')) {
    for (const key of ['numMCQs', 'short', 'long', 'scenario', 'mcqMarks', 'writtenMarks', 'difficulty',
      'bloom', 'language', 'timeLimit', 'format']) {
      if (body[key] != null) settings[key] = body[key];
    }
    if (body.count != null && settings.numMCQs == null) settings.numMCQs = body.count;
    assessment.settings(settings);
  }
  if (selection != null) {
    check(typeof selection === 'object' && !Array.isArray(selection));
    check(Object.keys(selection).every(k => ['pages', 'passage', 'start', 'end'].includes(k)));
    check(JSON.stringify(selection).length <= 100000);
  }
  return { requestId, videoId, quizId, steps, selection, settings, goal: body.goal?.trim(), attemptId: body.attemptId,
    question: steps.includes('explain') ? question.trim() : undefined };
}

const LEASE_MS = 180000;
const MAX_TRANSITIONS = 10;
const SUMMARY_FIELDS = 'isPublished classroomId mode createdBy videoId';

async function context(flow, brief = false) {
  const user = String(flow.owner);
  const created = flow.steps.includes('assess');
  let video;
  if (created || !flow.quizId) {
    const query = personalVideo(String(flow.videoId), user);
    const needsSource = !brief && [...tools, 'assess'].includes(flow.steps[flow.cursor]);
    video = requireAccess(await (needsSource ? query : query.select('_id')));
  }
  if (!flow.quizId || (created && flow.cursor <= flow.steps.indexOf('assess'))) return { video };
  const quiz = requireAccess(await authorizedQuiz(flow.quizId, user, brief ? SUMMARY_FIELDS : undefined));
  requireAccess(String(quiz.videoId) === String(flow.videoId));
  const attempt = await Attempt.findOne({
    quizId: quiz._id, studentId: user, status: { $in: ['in-progress', 'completed'] },
    ...(flow.attemptId ? { _id: flow.attemptId } : {})
  }, brief ? 'gradeVersion' : undefined).sort({ completedAt: -1, _id: -1 });
  if (flow.attemptId) requireAccess(attempt);
  return { quiz, attempt, video };
}

function pending(quiz, attempt) {
  return quiz.classroomId && attempt.saqAnswers.some(a => a.uncertain && !a.review?.by);
}

function view(flow, attempt, brief = false) {
  const stale = flow.gradeVersion != null && flow.gradeVersion !== (attempt?.gradeVersion || 0);
  const cursor = stale ? flow.steps.findIndex(s => guidance.includes(s) || s === 'evaluate') : flow.cursor;
  const outputs = flow.outputs || {};
  return { id: flow.id, goal: flow.goal, title: flow.title, classroomId: flow.classroomId,
    videoId: flow.videoId, quizId: cursor > flow.steps.indexOf('assess') ? flow.quizId : undefined,
    attemptId: attempt?._id, steps: flow.steps, remaining: flow.steps.slice(cursor),
    status: stale ? 'ready' : flow.status, updatedAt: flow.updatedAt,
    ...(!brief && { outputs: Object.fromEntries(flow.steps.slice(0, cursor).map(k => [k, outputs[k]])) }) };
}

function endpoint(handler) {
  return async (req, res) => {
    try { return res.json({ success: true, ...await handler(req) }); }
    catch (error) {
      if (error instanceof FlowError) return res.status(error.status).json({ success: false, message: error.message });
      return ai.fail(res, error);
    }
  };
}

exports.create = endpoint(req => savePlan(plan(req.body || {}), req.user.id));
exports.createPlan = (owner, body) => savePlan(plan(body), owner);
async function savePlan(input, owner) {
  const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  if (input.quizId) {
    const quiz = requireAccess(await authorizedQuiz(input.quizId, owner));
    if (input.attemptId) requireAccess(await Attempt.exists({
      _id: input.attemptId, quizId: quiz._id, studentId: owner, status: 'completed'
    }));
    input.videoId = quiz.videoId;
    input.title = quiz.title;
    input.classroomId = quiz.classroomId;
  } else {
    const source = requireAccess(await personalVideo(input.videoId, owner));
    select(source, input.selection);
    input.title = source.title;
    if (input.steps.includes('assess')) input.quizId = new Types.ObjectId();
  }
  await Flow.init();
  const key = { owner, requestId: input.requestId };
  let flow;
  try {
    flow = await Flow.findOneAndUpdate(key, { $setOnInsert: { ...input, owner, fingerprint, createdAt: new Date(), updatedAt: new Date() } },
      { upsert: true, returnDocument: 'after', timestamps: false,
        setDefaultsOnInsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
    flow = requireAccess(await Flow.findOne(key));
  }
  if (flow.fingerprint !== fingerprint) throw new FlowError(409, 'Request ID already used for another plan.');
  return { workflow: view(flow, (await context(flow, true)).attempt) };
}

function key(req) {
  return { _id: requireAccess(id(req.params.id) && req.params.id), owner: req.user.id };
}

exports.get = endpoint(async req => {
  const flow = requireAccess(await Flow.findOne(key(req)));
  return { workflow: view(flow, (await context(flow, true)).attempt) };
});

exports.list = endpoint(async req => {
  const query = { owner: req.user.id };
  if (req.query.before) query._id = { $lt: requireAccess(id(req.query.before) && req.query.before) };
  const batch = await Flow.find(query).select('-selection -question -outputs -settings').sort({ _id: -1 }).limit(21);
  // Use the same permission checks as resume, with small projections and
  // bounded parallelism. Preserve pagination order even when access is revoked.
  const workflows = [];
  const page = batch.slice(0, 20);
  for (let offset = 0; offset < page.length; offset += 4) {
    const visible = await Promise.all(page.slice(offset, offset + 4).map(async flow => {
      try { return view(flow, (await context(flow, true)).attempt, true); }
      catch (error) {
        if (error instanceof FlowError && error.status === 404) return null;
        throw error;
      }
    }));
    workflows.push(...visible.filter(Boolean));
  }
  return { workflows, before: batch.length > 20 ? batch[19].id : null };
});

// Record each step with a fencing token. A crashed worker can be replaced after
// expiry, but can no longer advance the cursor or release the replacement's lease.
async function checkpoint(flow, changes) {
  const saved = await Flow.findOneAndUpdate({ _id: flow._id, lease: flow.lease, cursor: flow.cursor },
    { $set: { ...changes, expires: new Date(Date.now() + LEASE_MS) } }, { returnDocument: 'after' });
  if (!saved) throw new FlowError(409, 'Workflow changed. Reload to continue.');
  return saved;
}

async function materialStep(flow, video, step) {
  const source = select(video, flow.selection);
  if (step === 'assess') {
    // Reserve the quiz ID at plan creation. A crash after insert reuses it.
    if (!await Quiz.exists({ _id: flow.quizId })) {
      const data = await assessment.build(source, flow.settings || {});
      requireAccess(await personalVideo(String(video._id), String(flow.owner)).select('_id'));
      if (!await Flow.exists({ _id: flow._id, lease: flow.lease, cursor: flow.cursor })) {
        throw new FlowError(409, 'Workflow changed. Reload to continue.');
      }
      await Quiz.updateOne({ _id: flow.quizId }, { $setOnInsert: {
        ...data, videoId: video._id, title: video.title + ' Quiz', createdBy: flow.owner,
        mode: 'personal', isPublished: true
      } }, { upsert: true, runValidators: true });
    }
    return { quizId: flow.quizId };
  }
  const answer = await ai.answer(source, step === 'explain' ? flow.question : undefined);
  return { text: answer.text, citation: answer.citation, keyTopics: answer.keyTopics,
    keyTerms: answer.keyTerms, takeaways: answer.takeaways };
}

exports.resume = endpoint(async req => {
  const filter = key(req);
  const lease = randomUUID();
  let flow = await Flow.findOneAndUpdate({ ...filter, $or: [{ lease: null }, { expires: { $lte: new Date() } }] },
    { $set: { lease, expires: new Date(Date.now() + LEASE_MS) } }, { returnDocument: 'after' });
  if (!flow) {
    requireAccess(await Flow.exists(filter));
    throw new FlowError(409, 'Workflow is already running.');
  }
  // Some generation retries may span multiple AI timeouts. Renew only the
  // current worker's lease. The checkpoint CAS still fences a replaced worker.
  const heartbeat = setInterval(() => {
    Flow.updateOne({ ...filter, lease }, { $set: { expires: new Date(Date.now() + LEASE_MS) } },
      { timestamps: false }).catch(() => console.warn('Study lease renewal failed'));
  }, LEASE_MS / 3);
  heartbeat.unref();
  try {
    for (let transitions = 0; transitions < MAX_TRANSITIONS; transitions++) {
      const { video, quiz, attempt } = await context(flow);
      const snapshot = view(flow, attempt);
      if (snapshot.remaining.length !== flow.steps.length - flow.cursor) {
        flow = await checkpoint(flow, { cursor: flow.steps.length - snapshot.remaining.length,
          outputs: snapshot.outputs, gradeVersion: null, status: 'ready' });
        continue;
      }
      if (flow.status === 'completed') return { workflow: snapshot };
      const step = flow.steps[flow.cursor];
      let output;
      const changes = {};
      if (tools.includes(step) || step === 'assess') {
        output = await materialStep(flow, video, step);
      } else {
        if (attempt) changes.attemptId = attempt._id;
        if (attempt?.status !== 'completed' || pending(quiz, attempt)) {
          changes.status = attempt?.status === 'completed' ? 'awaiting_review' : 'awaiting_submission';
          flow = await checkpoint(flow, changes);
          return { workflow: view(flow, attempt) };
        }
        await reward(attempt);
        changes.gradeVersion = attempt.gradeVersion || 0;
        output = step === 'evaluate' ? { totalScore: attempt.totalScore } : await advise(step, quiz, attempt);
      }
      const cursor = flow.cursor + 1;
      flow = await checkpoint(flow, { ...changes, outputs: { ...flow.outputs, [step]: output }, cursor,
        status: cursor === flow.steps.length ? 'completed' : 'ready' });
    }
    throw new FlowError(409, 'Grades changed during generation. Resume again.');
  } finally {
    clearInterval(heartbeat);
    await Flow.updateOne({ ...filter, lease }, { $unset: { lease: 1, expires: 1 } });
  }
});
