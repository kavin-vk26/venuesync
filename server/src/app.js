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

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
  : ['http://localhost:3000', 'http://127.0.0.1:5500'];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(origin)) return callback(null, true);
    // Development convenience: allow any localhost / 127.0.0.1 origin on any port
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
    callback(new Error(`CORS: origin ${origin} not allowed`));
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
