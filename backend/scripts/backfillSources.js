const { databaseUri } = require('../config/environment');
const mongoose = require('mongoose');
const { backfill } = require('../services/learningSources');

async function run() {
  await mongoose.connect(databaseUri());
  try {
    console.log('Learning sources synchronized:', await backfill());
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(error => {
  console.error('Source migration failed:', error.name);
  process.exitCode = 1;
});
