const mongoose = require('mongoose');
const { databaseUri } = require('./environment');

const connectDB = async () => {
  try {
    await mongoose.connect(databaseUri(), { serverSelectionTimeoutMS: 10000 });
    console.log('EduTrace database connected.');
  } catch (error) {
    console.error('MongoDB connection failed. Check EDUTRACE_MONGODB_URI and the database process.', error.name);
    process.exit(1);
  }
};

module.exports = connectDB;
