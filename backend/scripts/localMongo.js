// Isolated development database. Never start or reconfigure a system MongoDB service.
const { MongoClient } = require('mongoose').mongo;
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { once } = require('node:events');
const { localDatabaseUri } = require('../config/environment');

async function start() {
  const uri = localDatabaseUri();
  const config = new URL(uri);
  if (config.protocol !== 'mongodb:' || config.host !== '127.0.0.1:27018' ||
      config.pathname !== '/edutrace_v2' || config.username !== 'edutrace' ||
      !config.password || config.search) {
    throw new Error('This launcher supports the isolated local EduTrace configuration only.');
  }
  const root = path.join(__dirname, '../.local');
  const db = path.join(root, 'mongodb');
  const secretPath = path.join(root, 'mongo-admin');
  fs.mkdirSync(db, { recursive: true });
  const probe = net.createServer().listen(27018, '127.0.0.1');
  await once(probe, 'listening');
  await new Promise(resolve => probe.close(resolve));
  if (!fs.existsSync(secretPath)) {
    if (fs.readdirSync(db).length) throw new Error('Missing local administrator credentials.');
    fs.writeFileSync(secretPath, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 });
  }
  const password = fs.readFileSync(secretPath, 'utf8').trim();
  const child = spawn('mongod', ['--auth', '--bind_ip', '127.0.0.1', '--port', '27018',
    '--dbpath', db, '--logpath', path.join(root, 'mongo.log'), '--logappend'],
    { stdio: 'ignore', windowsHide: true });
  const exit = once(child, 'exit');
  const host = 'mongodb://127.0.0.1:27018';
  const options = { serverSelectionTimeoutMS: 10000, directConnection: true };
  const admin = new MongoClient(host, { ...options, auth: { username: 'localAdmin', password } });
  const app = new MongoClient(uri, options);
  try {
    if (!fs.existsSync(path.join(root, 'initialized'))) {
      const local = new MongoClient(host, options);
      try {
        await Promise.race([local.connect(), exit.then(() => { throw new Error('mongod exited'); })]);
        await local.db('admin').command({ createUser: 'localAdmin', pwd: password, roles: ['root'] })
          .catch(error => { if (error.code !== 13 && error.code !== 51003) throw error; });
      } finally {
        await local.close();
      }
      await admin.connect();
      const info = await admin.db('admin').command({ serverStatus: 1 });
      if (info.pid !== child.pid) throw new Error('Unexpected database process.');
      const target = admin.db('edutrace_v2');
      const { users } = await target.command({ usersInfo: 'edutrace' });
      if (!users.length) await target.command({
        createUser: 'edutrace', pwd: config.password, roles: ['readWrite']
      });
      fs.writeFileSync(path.join(root, 'initialized'), 'edutrace_v2');
    }
    await app.connect();
    await app.db().command({ ping: 1 });
    console.log('Authenticated local MongoDB ready on 127.0.0.1:27018 (edutrace_v2).');
    if (process.argv.includes('--check')) {
      await admin.connect();
      await admin.db('admin').command({ shutdown: 1, force: true })
        .catch(error => { if (error.name !== 'MongoNetworkError') throw error; });
    }
  } catch (error) {
    if (child.exitCode === null) child.kill();
    throw error;
  } finally {
    await app.close();
    await admin.close();
  }
  await exit;
}

start().catch(error => {
  console.error('Local MongoDB startup failed. Check mongod, port 27018 and backend/.local/mongo.log.',
    error.name, error.code || '');
  process.exitCode = 1;
});
