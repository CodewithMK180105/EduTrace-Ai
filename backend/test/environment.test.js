const test = require('node:test');
const assert = require('node:assert/strict');
const { MongoClient } = require('mongoose').mongo;
const { databaseUri, localDatabaseUri } = require('../config/environment');

const config = {
  EDUTRACE_MONGODB_URI: 'mongodb://127.0.0.1:27018/edutrace_v2',
  EDUTRACE_ATLAS_HOST: 'example.mongodb.net',
  EDUTRACE_ATLAS_USER: 'fixture',
  EDUTRACE_ATLAS_PASSWORD: 'example@#/?:%$'
};

test('Atlas uses the EduTrace database and encodes credentials once', () => {
  const client = new MongoClient(databaseUri(config));
  assert.equal(client.db().databaseName, 'edutrace_v2');
  assert.equal(client.options.credentials.source, 'admin');
  assert.equal(client.options.credentials.password, config.EDUTRACE_ATLAS_PASSWORD);
  assert.equal(client.options.tls, true);
});

test('local database stays independent and invalid Atlas settings fail closed', () => {
  assert.equal(localDatabaseUri(config), config.EDUTRACE_MONGODB_URI);
  assert.equal(databaseUri({ ...config, EDUTRACE_ATLAS_PASSWORD: '' }), config.EDUTRACE_MONGODB_URI);
  assert.throws(() => databaseUri({ ...config, EDUTRACE_ATLAS_HOST: 'invalid' }));
});
