const express = require('express');
const { authenticate, authorise, authoriseArea } = require('../middleware/auth');
const upload = require('../middleware/upload');
const {
  listEvents, getEvent, createEvent, updateEvent,
  submitEvent, reviewEvent, cancelEvent, publishEvent, getAuditLog, completeEvent,
  getDecisionBrief,
} = require('../controllers/eventsController');
const pool = require('../config/database');
const { success, error } = require('../utils/response');

const router = express.Router();
const opsOrAdmin = authorise('admin', 'operations_manager');

// ── Upload event poster ───────────────────────────────────────────────────────
router.post('/:id/poster',
  authenticate,
  upload.single('poster'),
  async (req, res, next) => {
    try {
      if (!req.file) return error(res, 'No file uploaded', 400);

      const { rows: [ev] } = await pool.query('SELECT organiser_id, status FROM events WHERE id = $1', [req.params.id]);
      if (!ev) return error(res, 'Event not found', 404);

      // Only the organiser who owns it, or admin, can set a poster
      if (req.user.role === 'organiser' && ev.organiser_id !== req.user.id) {
        return error(res, 'Forbidden', 403);
      }

      const posterUrl = '/assets/posters/' + req.file.filename;
      await pool.query('UPDATE events SET poster_url = $1 WHERE id = $2', [posterUrl, req.params.id]);
      return success(res, { poster_url: posterUrl });
    } catch (err) { return next(err); }
  }
);

router.get('/',    authenticate, listEvents);
router.get('/:id', authenticate, getEvent);

router.post('/', authenticate, authorise('organiser'), createEvent);
router.patch('/:id', authenticate, updateEvent);

router.post('/:id/submit',         authenticate, submitEvent);
router.post('/:id/review',         authenticate, opsOrAdmin, authoriseArea, reviewEvent);
router.post('/:id/cancel',         authenticate, cancelEvent);
router.post('/:id/publish',        authenticate, opsOrAdmin, publishEvent);
router.post('/:id/complete',       authenticate, opsOrAdmin, authoriseArea, completeEvent);
router.get('/:id/audit',           authenticate, getAuditLog);
router.get('/:id/decision-brief',  authenticate, opsOrAdmin, getDecisionBrief);

module.exports = router;
