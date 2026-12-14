const passport = require('passport');
const pool = require('../config/database');
const { error } = require('../utils/response');

const authenticate = (req, res, next) =>
  passport.authenticate('jwt', { session: false }, (err, user) => {
    if (err) return next(err);
    if (!user) return error(res, 'Unauthorised', 401);
    req.user = user;
    return next();
  })(req, res, next);

const authorise = (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      return error(res, 'Forbidden', 403);
    }
    return next();
  };

/**
 * authoriseArea — for ops managers, checks they are assigned to the event's space.
 * Admin always passes. Must be used AFTER authenticate.
 * Expects the event id in req.params.id.
 * Attaches req.eventSpaceId for downstream use.
 */
const authoriseArea = async (req, res, next) => {
  try {
    if (req.user.role === 'admin') return next();

    const eventId = req.params.id;
    const { rows: [event] } = await pool.query(
      'SELECT space_id, organiser_id FROM events WHERE id = $1',
      [eventId]
    );
    if (!event) return error(res, 'Event not found', 404);

    req.eventSpaceId = event.space_id;

    if (req.user.role === 'organiser') {
      // Organisers can only access their own events
      if (event.organiser_id !== req.user.id) return error(res, 'Forbidden', 403);
      return next();
    }

    if (req.user.role === 'operations_manager') {
      // Allow if assigned to the primary space OR to any additional space in this event
      const { rows } = await pool.query(
        `SELECT 1
         FROM manager_area_assignments maa
         WHERE maa.manager_id = $1 AND maa.is_active = TRUE
           AND (maa.space_id = $2
                OR EXISTS (
                  SELECT 1 FROM event_space_requests esr_a
                  WHERE esr_a.event_id = $3 AND esr_a.space_id = maa.space_id
                ))
         LIMIT 1`,
        [req.user.id, event.space_id, eventId]
      );
      if (!rows.length) return error(res, 'Forbidden — not assigned to this area', 403);
      return next();
    }

    return error(res, 'Forbidden', 403);
  } catch (err) { return next(err); }
};

module.exports = { authenticate, authorise, authoriseArea };
