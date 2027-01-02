const { port, origin: frontendOrigin } = require('./config/environment').serverSettings();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const connectDB = require('./config/db');


const app = express();

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
// CORS configuration
const allowedOrigins = [
  'http://localhost:3000',
  'https://localhost:3000',
  'http://localhost:3001',
  'https://localhost:3001',
  'http://127.0.0.1:3000',
  'https://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'https://127.0.0.1:3001',
  frontendOrigin,
].filter(Boolean);

const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    // Allowed origins for development and production
    if (allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

app.use(cors(corsOptions));
app.use(helmet());
// Keep OAuth codes, state and Drive page tokens out of access logs.
app.use('/api/integrations/google', require('./routes/google'));
// Traced study requests use operation labels instead of URL paths containing record IDs.
app.use(morgan('dev', { skip: (_req, res) => res.hasHeader('X-Study-Trace') }));

// Basic route
app.get('/', (req, res) => {
  res.send('Smart-Quiz API is running...');
});

// Routes will go here
app.use('/api/auth', require('./routes/auth'));
app.use('/api/personal', require('./routes/personal'));
app.use('/api/mcp', require('./routes/mcp'));
app.use('/api/classroom', require('./routes/classroom'));
app.use('/api/quiz', require('./routes/quiz'));
app.use('/api/chat', require('./routes/chat'));
app.use('/api/coins', require('./routes/coins'));
app.use('/api/store', require('./routes/store'));
app.use('/api/transcription', require('./routes/transcription'));

connectDB().then(() => {
  require('./services/indexJobs').start();
  const server = app.listen(port, () => console.log(`Server running on port ${port}`));
  require('./services/voiceSocket')(server, allowedOrigins);
  server.timeout = 600000;
});
