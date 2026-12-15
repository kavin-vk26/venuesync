require('dotenv').config();

const express  = require('express');
const cors     = require('cors');
const helmet   = require('helmet');
const morgan   = require('morgan');

const passport    = require('./config/passport');
const errorHandler = require('./middleware/errorHandler');
const healthRouter = require('./routes/health');
const authRouter   = require('./routes/auth');
const spacesRouter = require('./routes/spaces');
const resourcesRouter = require('./routes/resources');
const eventsRouter = require('./routes/events');
const { calendarRouter, dashboardRouter, publicRouter, usersRouter } = require('./routes/misc');
const allocationsRouter   = require('./routes/allocations');
const notificationsRouter = require('./routes/notifications');
const aiRouter = require('./routes/ai');

const app = express();

app.use(helmet());

const allowedOrigins = [
  // Always allow the production Netlify frontend
  'https://warm-cendol-362238.netlify.app',
  // Allow any additional origins from environment variable
  ...(process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : []),
  // Local development defaults
  'http://localhost:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
];

app.use(cors({
  origin: (origin, callback) => {
    // No origin = same-origin or non-browser request (curl, Render health checks) — allow
    if (!origin) return callback(null, true);
    // Explicitly allowed origins from env
    if (allowedOrigins.includes(origin)) return callback(null, true);
    // Always allow localhost / 127.0.0.1 on any port for development
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    // Unknown origin — reject cleanly (not with an Error that causes 500)
    return callback(null, false);
  },
  credentials: true,
}));

if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(passport.initialize());

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/health',    healthRouter);
app.use('/api/auth',      authRouter);
app.use('/api/spaces',    spacesRouter);
app.use('/api/resources', resourcesRouter);
app.use('/api/events',    eventsRouter);
app.use('/api/calendar',  calendarRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/public',    publicRouter);
app.use('/api/users',     usersRouter);
app.use('/api/ai',            aiRouter);
app.use('/api/allocations',   allocationsRouter);
app.use('/api/notifications', notificationsRouter);

app.use((req, res) => res.status(404).json({ success: false, message: 'Route not found' }));
app.use(errorHandler);

module.exports = app;
