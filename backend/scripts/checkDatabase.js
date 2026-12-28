const { MongoClient } = require('mongoose').mongo;
const { databaseUri } = require('../config/environment');

async function check() {
  const uri = databaseUri();
  const provider = uri.startsWith('mongodb+srv:') ? 'Atlas' : 'MongoDB';
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    await client.db().command({ ping: 1 });
    await client.db().collection('users').findOne({}, { projection: { _id: 1 } });
    console.log(provider, 'ping and read access verified for', client.db().databaseName);
  } finally {
    await client.close();
  }
}

check().catch(error => {
  console.error('Database verification failed:', error.name, error.code || '');
  process.exitCode = 1;
});
