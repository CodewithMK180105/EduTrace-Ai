const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env.local'), quiet: true });

function localDatabaseUri(env = process.env) {
  const uri = env.EDUTRACE_MONGODB_URI;
  if (!uri) throw new Error('Set EDUTRACE_MONGODB_URI in backend/.env.local.');
  return uri;
}

function databaseUri(env = process.env) {
  const { EDUTRACE_ATLAS_PASSWORD: password, EDUTRACE_ATLAS_HOST: host,
    EDUTRACE_ATLAS_USER: user } = env;
  if (!password) return localDatabaseUri(env);
  if (!user || !/^[a-z0-9.-]+\.mongodb\.net$/i.test(host || '')) {
    throw new Error('Check the Atlas host and database username.');
  }
  const credentials = encodeURIComponent(user) + ':' + encodeURIComponent(password);
  return 'mongodb+srv://' + credentials + '@' + host +
    '/edutrace_v2?authSource=admin&retryWrites=true&w=majority&appName=EduTrace';
}

function serverSettings() {
  if ((process.env.EDUTRACE_JWT_SECRET || '').length < 32) {
    throw new Error('Set a fresh EDUTRACE_JWT_SECRET in backend/.env.local.');
  }
  const port = Number(process.env.EDUTRACE_PORT || 5050);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid EDUTRACE_PORT.');
  return { port, origin: process.env.EDUTRACE_FRONTEND_URL || 'http://localhost:3000' };
}

module.exports = { databaseUri, localDatabaseUri, serverSettings };
