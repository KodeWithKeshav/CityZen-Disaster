// Load environment variables from the project .env (resolve relative to this file)
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const { supabase } = require('./config/supabase');
const { getServerConfig } = require('./utils/networkUtils');

// Debug environment variables only in development
if (process.env.NODE_ENV !== 'production') {
  console.log('🔧 Environment Debug:', {
    ROBOFLOW_API_KEY: process.env.ROBOFLOW_API_KEY ? 'SET' : 'NOT SET',
    SUPABASE_URL: process.env.SUPABASE_URL ? 'SET' : 'NOT SET',
    NODE_ENV: process.env.NODE_ENV || 'development'
  });
}

// Ensure JWT secret exists
if (!process.env.JWT_SECRET || !process.env.JWT_SECRET.trim()) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required in production');
  } else {
    console.warn('⚠️  Using default JWT secret for development. Set JWT_SECRET in production!');
    process.env.JWT_SECRET = 'dev-secret-change-me';
  }
}

const app = express();
const serverConfig = getServerConfig();
const { host, port, url } = serverConfig;

// Make supabase available to routes
app.set('supabase', supabase);

// Middleware
app.use(helmet());

// Enable response compression for faster transfers
app.use(compression());

// CORS configuration - allow frontend origins
const customFrontendOrigins = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(',').map((u) => u.trim().replace(/\/+$/, '')).filter(Boolean)
  : [];

const allowedOrigins = [
  'http://localhost:8081',   // Expo development server
  'http://localhost:3000',   // React development server
  'http://localhost:5173',   // Vite development server
  'http://localhost:19006',  // Expo web development
  'https://civic-rezo-frontend.netlify.app',           // Netlify (legacy)
  'https://urbanpulse-frontend-gamma.vercel.app',      // Vercel production
  /^https:\/\/urbanpulse-frontend-gamma-.*\.vercel\.app$/, // Vercel preview deployments
  ...customFrontendOrigins
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);

    const isAllowed = allowedOrigins.some(allowed =>
      allowed instanceof RegExp ? allowed.test(origin) : allowed === origin
    );

    if (isAllowed) return callback(null, true);

    // In development, allow all origins
    if (process.env.NODE_ENV !== 'production') {
      return callback(null, true);
    }

    const corsError = new Error('Not allowed by CORS');
    corsError.status = 403;
    callback(corsError);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Lightweight logging - only in development
if (process.env.NODE_ENV !== 'production') {
  app.use(morgan('dev'));
} else {
  app.use(morgan('tiny'));
}

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Auth middleware - attaches req.user when a valid Bearer JWT is present
const { authenticateUser, authorizeUserType } = require('./middleware/auth');
app.use(authenticateUser);

// ----------------------------------------------------------------------------
// Routes -- Post-Disaster Damage Intelligence redesign
// ----------------------------------------------------------------------------
// Shared infrastructure, reused unchanged by the disaster app below: auth,
// media upload/transcription/translation/TTS, chatbot, feedback, weather.
app.use('/api/auth', require('./routes/auth'));
app.use('/cloudinary', require('./routes/cloudinary'));
app.use('/api/transcribe', require('./routes/transcribe'));
app.use('/api/translate', require('./routes/translate'));
app.use('/api/chatbot', require('./routes/chatbot'));
app.use('/api/tts', require('./routes/tts'));
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/weather', require('./routes/weather'));
app.use('/api/image-analysis', require('./routes/imageAnalysis'));

// New disaster-domain routes (see routes/disaster/*, services/disaster/*).
app.use('/api/disaster/observations', require('./routes/disaster/observations'));
app.use('/api/disaster/incidents', require('./routes/disaster/incidents'));
app.use('/api/disaster/alerts', require('./routes/disaster/alerts'));
app.use('/api/disaster/admin', authorizeUserType(['admin']), require('./routes/disaster/admin'));
app.use('/api/disaster/flood-intel', require('./routes/disaster/floodIntelligence'));
app.use('/api/disaster/intel', require('./routes/disaster/multiHazard'));

// The civic-complaint route files below are intentionally left UNMOUNTED
// (not deleted -- see the redesign plan): routes/complaints.js,
// routes/adminComplaints.js (mounted inside routes/admin.js),
// routes/heatMap.js, routes/locationPriority.js and
// routes/dynamicPriority.js (the Kalman forecasting/"predictive" engine,
// disconnected per the redesign's explicit instruction) are all still on
// disk, untouched, for reference or a future restore -- they are simply no
// longer part of the live app.

// Health check
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'CivicStack Backend Server is running',
    timestamp: new Date().toISOString()
  });
});

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'Post-Disaster Damage Intelligence API',
    version: '2.0.0',
    endpoints: [
      '/api/auth - Authentication routes',
      '/api/disaster/observations - Submit and review damage observations',
      '/api/disaster/incidents - Consolidated, prioritised damage incidents',
      '/api/disaster/alerts - Real-time weather/earthquake/flood-cyclone alerts',
      '/api/disaster/admin - Hazard types, response agencies, dashboard stats',
      '/health - Health check'
    ]
  });
});

// 404 handler — must come before the error handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

// Error handling middleware — must be last (4-arg signature)
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error(err.stack);
  }
  res.status(status).json({
    success: false,
    message: status < 500 ? err.message : 'Something went wrong!',
    error: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// Only auto-start the HTTP listener when this file is run directly
// (`node server.js`, including in production deployment). When it is
// `require()`d instead - e.g. by the integration/system test suites via
// supertest - the Express `app` is exported without binding a port, so
// multiple test files can import it concurrently without a port conflict.
if (require.main === module) {
  app.listen(port, host, () => {
    console.log(`🚀 Post-Disaster Damage Intelligence Backend is running on ${url}`);
    console.log(`📊 Health check: ${url}/health`);
    console.log(`📱 API endpoints: ${url}/api`);
    console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log('⭐ Server is ready to accept connections');
  });

  // Background jobs -- only started for the real process, never when this
  // file is require()d by the test suite (see comment above), so tests
  // never spin up a live cron tick against the test database. Replaces the
  // civic app's dynamicPriority/recomputeJob (the Kalman forecasting
  // "predictive engine", disconnected per the redesign) with the disaster
  // alerts poller -- a data-ingestion job, not a forecasting one (see
  // services/disaster/alerts/alertsPoller.js module doc).
  require('./services/disaster/alerts/alertsPoller').startDisasterAlertsScheduler();
}

module.exports = app;
