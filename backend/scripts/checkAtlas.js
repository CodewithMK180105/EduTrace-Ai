// Invoked by smoke.py --atlas with an isolated in-memory Qdrant instance.
const { databaseUri, serverSettings } = require('../config/environment');
const mongoose = require('mongoose');
const express = require('express');
const crypto = require('node:crypto');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const User = require('../models/User');
const Video = require('../models/Video');
const Source = require('../models/LearningSource');
const Quiz = require('../models/Quiz');
const Chat = require('../models/ChatSession');

async function run() {
  serverSettings();
  const uri = databaseUri();
  if (!uri.startsWith('mongodb+srv://') || !process.env.AI_SERVICE_URL?.startsWith('http://127.0.0.1:')) {
    throw new Error('Missing Atlas or test configuration');
  }
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 12000 });
  const app = express();
  app.use(express.json());
  for (const name of ['auth', 'personal', 'chat', 'quiz']) app.use('/' + name, require('../routes/' + name));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const users = [];
  async function account() {
    const credentials = { name: 'Temporary Atlas check', email: crypto.randomUUID() + '@example.invalid',
      password: crypto.randomBytes(24).toString('hex') };
    const base = 'http://127.0.0.1:' + server.address().port + '/auth/';
    const post = path => fetch(base + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials)
    });
    const signup = await post('signup');
    assert.equal(signup.status, 201);
    const { user } = await signup.json();
    users.push(user.id);
    const login = await post('login');
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const profile = await fetch(base + 'me', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).user._id, user.id);
    return user;
  }
  try {
    const first = await account();
    const second = await account();
    console.log('Atlas registration, login and authenticated profile passed');
    await require('./checkDocuments')(server, first, second);
  } finally {
    server.close();
    if (users.length) {
      for (const [model, field] of [[require('../models/QuizAttempt'), 'studentId'], [Chat, 'userId'], [Quiz, 'createdBy'], [Source, 'ownerId'],
        [Video, 'uploadedBy'], [User, '_id']]) {
        const filter = { [field]: { $in: users } };
        await model.deleteMany(filter);
        assert.equal(await model.countDocuments(filter), 0);
      }
      console.log('Verified temporary records removed');
    }
  }
}

run().catch(error => {
  console.error('Atlas check failed:', error.name, error.code || '');
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
