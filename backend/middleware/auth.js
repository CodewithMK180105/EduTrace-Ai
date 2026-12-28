const jwt = require('jsonwebtoken');
const User = require('../models/User');

const protect = async (req, res, next) => {
  const token = /^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) return res.status(401).json({ success: false, message: 'Sign in required.' });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.EDUTRACE_JWT_SECRET);
  } catch {
    return res.status(401).json({ success: false, message: 'Session invalid or expired. Sign in again.' });
  }
  try {
    req.user = await User.findById(decoded.id).select('-password');
  } catch {
    return res.status(503).json({ success: false, message: 'Account lookup unavailable. Please retry.' });
  }
  if (!req.user) return res.status(401).json({ success: false, message: 'Account unavailable. Sign in again.' });
  next();
};

const instructorAuth = (req, res, next) => {
  if (req.user && req.user.role === 'instructor') {
    next();
  } else {
    res.status(403).json({ success: false, message: 'Not authorized as an instructor' });
  }
};

module.exports = { protect, instructorAuth };
