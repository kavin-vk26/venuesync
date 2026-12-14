const pool = require('../config/database');
const { success, error } = require('../utils/response');

// ─── LIST NOTIFICATIONS for the authenticated user ───────────────────────────
async function listNotifications(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT n.*, e.title AS event_title
       FROM notifications n
       LEFT JOIN events e ON e.id = n.event_id
       WHERE n.user_id = $1
       ORDER BY n.created_at DESC
       LIMIT 50`,
      [req.user.id]
    );
    const unread = rows.filter(r => !r.is_read).length;
    return success(res, { notifications: rows, unread_count: unread });
  } catch (err) { return next(err); }
}

// ─── MARK ONE OR ALL AS READ ─────────────────────────────────────────────────
async function markRead(req, res, next) {
  try {
    const { all } = req.body;
    if (all) {
      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE user_id = $1',
        [req.user.id]
      );
    } else {
      await pool.query(
        'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
        [req.params.id, req.user.id]
      );
    }
    return success(res, { message: 'Marked as read' });
  } catch (err) { return next(err); }
}

// ─── INTERNAL HELPER — create a notification ─────────────────────────────────
// Called from eventsController, not exposed as a route.
async function createNotification(userId, type, title, message, eventId = null) {
  if (!userId) return;
  try {
    await pool.query(
      `INSERT INTO notifications (user_id, event_id, type, title, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, eventId, type, title, message]
    );
  } catch (err) {
    // Notifications are non-critical — log but don't throw
    console.error('Notification insert failed:', err.message);
  }
}

// ─── NOTIFY all ops managers assigned to a space ─────────────────────────────
async function notifyAreaManagers(spaceId, type, title, message, eventId = null) {
  try {
    const { rows } = await pool.query(
      `SELECT manager_id FROM manager_area_assignments
       WHERE space_id = $1 AND is_active = TRUE`,
      [spaceId]
    );
    for (const row of rows) {
      await createNotification(row.manager_id, type, title, message, eventId);
    }
  } catch (err) {
    console.error('notifyAreaManagers failed:', err.message);
  }
}

module.exports = { listNotifications, markRead, createNotification, notifyAreaManagers };
