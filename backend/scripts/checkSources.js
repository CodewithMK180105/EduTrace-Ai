// Test against a disposable local mongod. Never read the application's connection string.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { backfill } = require('../services/learningSources');
const Source = require('../models/LearningSource');
const User = require('../models/User');
const Video = require('../models/Video');
const Classroom = require('../models/Classroom');
const Quiz = require('../models/Quiz');
const Attempt = require('../models/QuizAttempt');
const Chat = require('../models/ChatSession');

async function check() {
  const students = await User.create(['first', 'second'].map(name => ({
    name, email: name + '@example.org', password: 'fixture-password'
  })));
  const [owner, peer] = students;
  const room = await Classroom.create({
    instructorId: owner._id, name: 'Class', classCode: 'ROOM01', students: [peer._id]
  });
  const common = { uploadedBy: owner._id, youtubeUrl: 'https://youtu.be/fixture0001',
    youtubeVideoId: 'fixture0001', title: 'Lecture' };
  const personal = await Video.create({ ...common, mode: 'personal' });
  const shared = await Video.create({ ...common, mode: 'college', classroomId: room._id });
  const quiz = await Quiz.create({ title: 'Existing', videoId: personal._id, createdBy: owner._id });
  const attempt = await Attempt.create({ quizId: quiz._id, studentId: owner._id });
  const history = await Chat.create({ videoId: shared._id, userId: peer._id,
    messages: [{ role: 'assistant', mainAnswer: 'Saved answer', timestampRange: '00:01:00 - 00:01:05' }] });
  await Chat.create({ videoId: shared._id, userId: owner._id });
  for (let pass = 0; pass < 2; pass++) assert.equal(await backfill(), 2);
  assert.equal(await Source.countDocuments(), 2);
  assert.equal(String((await Source.findById(personal.id)).ownerId), owner.id);
  assert.equal(String((await Source.findById(shared.id)).classroomId), room.id);
  assert.equal(String((await Attempt.findById(attempt.id).populate('quizId')).quizId.videoId), personal.id);
  console.log('Backfill preserved both IDs and quiz attempts across repeated runs');

  process.env.EDUTRACE_JWT_SECRET = crypto.randomBytes(32).toString('hex');
  const app = express();
  app.use(express.json());
  app.use('/quiz', require('../routes/quiz'));
  app.use('/classroom', require('../routes/classroom'));
  app.use('/auth', require('../routes/auth'));
  app.use('/chat', require('../routes/chat'));
  app.use('/personal', require('../routes/personal'));
  app.use('/mcp', require('../routes/mcp'));
  app.use('/integrations/google', require('../routes/google'));
  const server = app.listen(0, '127.0.0.1');
  require('../services/voiceSocket')(server, ['http://localhost:3000']);
  await once(server, 'listening');
  async function request(video, user, body) {
    return fetch('http://127.0.0.1:' + server.address().port + '/chat/' + video.id + (body ? '' : '/history'), {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json',
        Authorization: 'Bearer ' + jwt.sign({ id: user.id }, process.env.EDUTRACE_JWT_SECRET) }
    });
  }
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    const titleRequest = user => fetch(base+'/personal/video/'+personal.id+'/title',{
      method:'PUT', headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+jwt.sign({ id:user.id },process.env.EDUTRACE_JWT_SECRET)},
      body:JSON.stringify({youtubeVideoId:common.youtubeVideoId,title:'Lecture'})
    });
    assert.equal((await titleRequest(peer)).status,404);
    assert.equal((await titleRequest(owner)).status,204);
    assert.equal((await Video.findById(personal.id)).playerTitle,true);
    const verifyRemoval = await require('./checkMcp')(base,peer,owner,shared.id,personal.id);
    const login = await fetch(base + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: owner.email, password: 'fixture-password' })
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    assert.equal(jwt.verify(token, process.env.EDUTRACE_JWT_SECRET).id, owner.id);
    const profile = await fetch(base + '/auth/me', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).user.email, owner.email);
    console.log('Login and authenticated profile passed');
    assert.equal((await request(personal, owner)).status, 200);
    assert.equal((await request(personal, peer)).status, 404);
    const result = await (await request(shared, peer)).json();
    assert.equal(result.youtubeVideoId, shared.youtubeVideoId);
    assert.equal(result.sessions.length, 1);
    assert.equal(result.sessions[0]._id, history.id);
    assert.equal(result.sessions[0].messages[0].timestampRange, '00:01:00 - 00:01:05');
    if (process.env.ASSESSMENT_FIXTURE) await require('./checkAssessment')(base, owner, peer, room, shared);
    await Classroom.updateOne({ _id: room.id }, { $set: { students: [] } });
    assert.equal((await request(shared, peer)).status, 404);
    assert.equal((await request(shared, peer, { question: 'Review?', sessionId: history.id })).status, 404);
    await verifyRemoval();
    console.log('Personal access, history isolation, citations and enrollment revocation passed');
    if (process.argv.includes('--documents')) await require('./checkDocuments')(server, owner, peer);
  } finally {
    server.close();
  }
}

async function run() {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edutrace-test-'));
  const child = spawn('mongod', ['--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dir,
    '--logpath', path.join(dir, 'mongod.log'), '--wiredTigerCacheSizeGB', '0.25'],
    { windowsHide: true, stdio: 'ignore' });
  const ended = once(child, 'exit');
  let own = false;
  try {
    await Promise.race([
      mongoose.connect('mongodb://127.0.0.1:' + port + '/fixture', { serverSelectionTimeoutMS: 15000 }),
      ended.then(() => { throw new Error('Disposable mongod exited during setup'); })
    ]);
    const info = await mongoose.connection.db.admin().command({ serverStatus: 1 });
    assert.equal(info.pid, child.pid);
    own = true;
    process.env.EDUTRACE_FILE_DIR = path.join(dir, 'fixture-files');
    const jobs = require('../services/indexJobs');
    if (process.env.EDUTRACE_REDIS_URL) {
      jobs.start();
      for (let n = 0; n < 60 && !jobs.ready(); n++) await new Promise(r => setTimeout(r, 100));
      assert.ok(jobs.ready(), 'Redis did not become ready');
      console.log('Redis queue connected');
    }
    await check();
  } finally {
    await require('../services/indexJobs').stop();
    if (own) await mongoose.connection.db.admin().command({ shutdown: 1, force: true }).catch(() => {});
    await mongoose.disconnect();
    if (!own && child.exitCode === null) child.kill();
    await ended;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
