const pool = require('../config/database');
const { success, error } = require('../utils/response');
const { checkSpaceClash, checkResourceClashes, suggestFreeSlots, resourceAvailabilityDetails } = require('../utils/clashDetection');
const { createNotification, notifyAreaManagers } = require('./notificationsController');

// ─── HELPERS ─────────────────────────────────────────────────────────────────
async function logAudit(client, eventId, actorId, action, oldStatus, newStatus, notes) {
  await client.query(
    `INSERT INTO event_audit_log (event_id, actor_id, action, old_status, new_status, notes)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [eventId, actorId, action, oldStatus || null, newStatus || null, notes || null]
  );
}

function eventQuery(extraWhere = '', params = []) {
  return {
    text: `SELECT e.*,
             json_build_object('id', s.id, 'name', s.name, 'image_url', s.image_url) AS space,
             json_build_object('id', l.id, 'name', l.name, 'capacity', l.capacity, 'image_url', l.image_url) AS layout,
             json_build_object('id', u.id, 'name', u.name, 'email', u.email) AS organiser,
             COALESCE(
               json_agg(DISTINCT jsonb_build_object(
                 'resource_id', er.resource_id,
                 'name', r.name, 'type', r.type, 'quantity', er.quantity
               )) FILTER (WHERE er.resource_id IS NOT NULL), '[]'
             ) AS resources,
             COALESCE(
               json_agg(DISTINCT jsonb_build_object(
                 'id', esr.id, 'space_id', esr.space_id, 'space_name', sp2.name,
                 'space_image', sp2.image_url,
                 'layout_id', esr.layout_id, 'layout_name', lay2.name, 'layout_capacity', lay2.capacity,
                 'expected_attendance', esr.expected_attendance,
                 'setup_minutes', esr.setup_minutes, 'teardown_minutes', esr.teardown_minutes,
                 'parking_spaces_requested', esr.parking_spaces_requested,
                 'status', esr.status, 'review_notes', esr.review_notes,
                 'reviewed_at', esr.reviewed_at
               )) FILTER (WHERE esr.id IS NOT NULL), '[]'
             ) AS space_requests
           FROM events e
           JOIN spaces s  ON s.id = e.space_id
           JOIN layouts l ON l.id = e.layout_id
           JOIN users u   ON u.id = e.organiser_id
           LEFT JOIN event_resources er ON er.event_id = e.id
           LEFT JOIN resources r        ON r.id = er.resource_id
           LEFT JOIN event_space_requests esr ON esr.event_id = e.id
           LEFT JOIN spaces sp2  ON sp2.id  = esr.space_id
           LEFT JOIN layouts lay2 ON lay2.id = esr.layout_id
           ${extraWhere}
           GROUP BY e.id, s.id, l.id, u.id
           ORDER BY e.starts_at`,
    values: params,
  };
}

// ─── LIST ─────────────────────────────────────────────────────────────────────
async function listEvents(req, res, next) {
  try {
    const { status, space_id, from, to, organiser_id } = req.query;
    const conditions = [];
    const params = [];

    if (status)       { params.push(status);       conditions.push(`e.status = $${params.length}`); }
    if (space_id)     { params.push(space_id);     conditions.push(`e.space_id = $${params.length}`); }
    if (organiser_id) { params.push(organiser_id); conditions.push(`e.organiser_id = $${params.length}`); }
    if (from)         { params.push(from);         conditions.push(`e.starts_at >= $${params.length}`); }
    if (to)           { params.push(to);           conditions.push(`e.ends_at <= $${params.length}`); }

    // Organisers only see their own events
    if (req.user.role === 'organiser') {
      params.push(req.user.id);
      conditions.push(`e.organiser_id = $${params.length}`);
    }

    // Ops managers see events where their assigned area is the primary space
    // OR appears in event_space_requests (additional spaces)
    if (req.user.role === 'operations_manager') {
      const { rows: areas } = await pool.query(
        `SELECT space_id FROM manager_area_assignments
         WHERE manager_id = $1 AND is_active = TRUE`,
        [req.user.id]
      );
      if (!areas.length) return success(res, []);
      const ids = areas.map(a => a.space_id);
      params.push(ids);
      conditions.push(
        `(e.space_id = ANY($${params.length}::uuid[])
          OR EXISTS (
            SELECT 1 FROM event_space_requests esr_ops
            WHERE esr_ops.event_id = e.id
              AND esr_ops.space_id = ANY($${params.length}::uuid[])
          ))`
      );
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const q = eventQuery(where, params);
    const { rows } = await pool.query(q.text, q.values);
    return success(res, rows);
  } catch (err) { return next(err); }
}

// ─── GET ONE ──────────────────────────────────────────────────────────────────
async function getEvent(req, res, next) {
  try {
    const q = eventQuery('WHERE e.id = $1', [req.params.id]);
    const { rows } = await pool.query(q.text, q.values);
    if (!rows[0]) return error(res, 'Event not found', 404);

    // Organisers can only see their own
    if (req.user.role === 'organiser' && rows[0].organiser_id !== req.user.id) {
      return error(res, 'Forbidden', 403);
    }

    // Ops managers can see events where their area is primary OR in space_requests
    if (req.user.role === 'operations_manager') {
      const { rows: assigned } = await pool.query(
        `SELECT 1
         FROM manager_area_assignments maa
         WHERE maa.manager_id = $1 AND maa.is_active = TRUE
           AND (maa.space_id = $2
                OR EXISTS (
                  SELECT 1 FROM event_space_requests esr_g
                  WHERE esr_g.event_id = $3 AND esr_g.space_id = maa.space_id
                ))
         LIMIT 1`,
        [req.user.id, rows[0].space_id, req.params.id]
      );
      if (!assigned.length) return error(res, 'Forbidden — not assigned to this area', 403);
    }

    return success(res, rows[0]);
  } catch (err) { return next(err); }
}

// ─── CREATE ───────────────────────────────────────────────────────────────────
async function createEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const {
      title, description,
      // Primary space (required — also the "main" space for backward compat)
      space_id, layout_id,
      starts_at, ends_at,
      setup_minutes = 60, teardown_minutes = 60,
      expected_attendance,
      resources = [],
      recurrence = 'none', recurrence_end_date,
      // Additional space requests: [{ space_id, layout_id, expected_attendance, setup_minutes, teardown_minutes, parking_spaces_requested }]
      additional_spaces = [],
    } = req.body;

    // Validate primary layout belongs to primary space
    const { rows: [layout] } = await client.query(
      'SELECT * FROM layouts WHERE id = $1 AND space_id = $2', [layout_id, space_id]
    );
    if (!layout) return error(res, 'Layout does not belong to this space', 400);

    if (expected_attendance > layout.capacity) {
      return error(res, `Expected attendance (${expected_attendance}) exceeds layout capacity (${layout.capacity})`, 400);
    }

    const { rows: [event] } = await client.query(
      `INSERT INTO events
         (title, description, organiser_id, space_id, layout_id,
          starts_at, ends_at, setup_minutes, teardown_minutes,
          expected_attendance, recurrence, recurrence_end_date)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [title, description, req.user.id, space_id, layout_id,
       starts_at, ends_at, setup_minutes, teardown_minutes,
       expected_attendance, recurrence, recurrence_end_date || null]
    );

    // Insert primary space into event_space_requests
    await client.query(
      `INSERT INTO event_space_requests
         (event_id, space_id, layout_id, expected_attendance, setup_minutes, teardown_minutes)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (event_id, space_id) DO NOTHING`,
      [event.id, space_id, layout_id, expected_attendance, setup_minutes, teardown_minutes]
    );

    // Insert additional space requests
    for (const sr of additional_spaces) {
      // Validate layout belongs to space
      const { rows: [srLayout] } = await client.query(
        'SELECT capacity FROM layouts WHERE id = $1 AND space_id = $2', [sr.layout_id, sr.space_id]
      );
      if (!srLayout) {
        await client.query('ROLLBACK');
        return error(res, `Layout ${sr.layout_id} does not belong to space ${sr.space_id}`, 400);
      }
      // For parking zones we allow 0 attendance but require parking_spaces_requested
      const attendance = sr.expected_attendance || 0;
      await client.query(
        `INSERT INTO event_space_requests
           (event_id, space_id, layout_id, expected_attendance,
            setup_minutes, teardown_minutes, parking_spaces_requested)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (event_id, space_id) DO NOTHING`,
        [event.id, sr.space_id, sr.layout_id, attendance,
         sr.setup_minutes || 60, sr.teardown_minutes || 60,
         sr.parking_spaces_requested || null]
      );
    }

    // Insert resources
    for (const r of resources) {
      await client.query(
        'INSERT INTO event_resources (event_id, resource_id, quantity) VALUES ($1,$2,$3)',
        [event.id, r.resource_id, r.quantity]
      );
    }

    await logAudit(client, event.id, req.user.id, 'created', null, 'draft', null);
    await client.query('COMMIT');
    return success(res, event, 201);
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

// ─── UPDATE (draft only) ──────────────────────────────────────────────────────
async function updateEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [existing] } = await client.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!existing) return error(res, 'Event not found', 404);
    if (!['draft', 'changes_requested'].includes(existing.status)) {
      return error(res, 'Only draft or changes-requested events can be edited', 400);
    }
    if (req.user.role === 'organiser' && existing.organiser_id !== req.user.id) {
      return error(res, 'Forbidden', 403);
    }

    const {
      title, description, space_id, layout_id,
      starts_at, ends_at, setup_minutes, teardown_minutes,
      expected_attendance, resources,
    } = req.body;

    const newSpaceId    = space_id    || existing.space_id;
    const newLayoutId   = layout_id   || existing.layout_id;
    const newStartsAt   = starts_at   || existing.starts_at;
    const newEndsAt     = ends_at     || existing.ends_at;
    const newSetup      = setup_minutes    ?? existing.setup_minutes;
    const newTeardown   = teardown_minutes ?? existing.teardown_minutes;
    const newAttendance = expected_attendance ?? existing.expected_attendance;

    // Validate layout
    const { rows: [layout] } = await client.query(
      'SELECT * FROM layouts WHERE id = $1 AND space_id = $2', [newLayoutId, newSpaceId]
    );
    if (!layout) return error(res, 'Layout does not belong to this space', 400);
    if (newAttendance > layout.capacity) {
      return error(res, `Attendance (${newAttendance}) exceeds capacity (${layout.capacity})`, 400);
    }

    const { rows: [updated] } = await client.query(
      `UPDATE events SET
         title = COALESCE($1, title), description = COALESCE($2, description),
         space_id = $3, layout_id = $4, starts_at = $5, ends_at = $6,
         setup_minutes = $7, teardown_minutes = $8, expected_attendance = $9,
         status = 'draft'
       WHERE id = $10 RETURNING *`,
      [title, description, newSpaceId, newLayoutId, newStartsAt, newEndsAt,
       newSetup, newTeardown, newAttendance, req.params.id]
    );

    if (resources) {
      await client.query('DELETE FROM event_resources WHERE event_id = $1', [req.params.id]);
      for (const r of resources) {
        await client.query(
          'INSERT INTO event_resources (event_id, resource_id, quantity) VALUES ($1,$2,$3)',
          [req.params.id, r.resource_id, r.quantity]
        );
      }
    }

    await logAudit(client, req.params.id, req.user.id, 'updated', existing.status, 'draft', null);
    await client.query('COMMIT');
    return success(res, updated);
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

// ─── SUBMIT ───────────────────────────────────────────────────────────────────
async function submitEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [event] } = await client.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event) return error(res, 'Event not found', 404);
    if (event.status !== 'draft' && event.status !== 'changes_requested') {
      return error(res, 'Only draft or changes-requested events can be submitted', 400);
    }
    if (req.user.role === 'organiser' && event.organiser_id !== req.user.id) {
      return error(res, 'Forbidden', 403);
    }

    await client.query(
      `UPDATE events SET status = 'submitted' WHERE id = $1`, [event.id]
    );
    await logAudit(client, event.id, req.user.id, 'submitted', event.status, 'submitted', null);
    await client.query('COMMIT');

    // Notify ops managers for ALL requested spaces, not just the primary space
    const { rows: spaceReqs } = await pool.query(
      'SELECT space_id FROM event_space_requests WHERE event_id = $1', [event.id]
    );
    const notifiedSpaces = new Set();
    for (const sr of spaceReqs) {
      if (!notifiedSpaces.has(sr.space_id)) {
        notifiedSpaces.add(sr.space_id);
        await notifyAreaManagers(
          sr.space_id,
          'event_submitted',
          'New Event Request',
          `"${event.title}" has been submitted and includes your area.`,
          event.id
        );
      }
    }
    // Also notify primary space (in case no space_requests rows exist for some reason)
    if (!notifiedSpaces.has(event.space_id)) {
      await notifyAreaManagers(
        event.space_id,
        'event_submitted',
        'New Event Request',
        `"${event.title}" has been submitted for your review.`,
        event.id
      );
    }

    return success(res, { message: 'Event submitted for approval' });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

// ─── APPROVE / REJECT / REQUEST CHANGES ──────────────────────────────────────
async function reviewEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { action, notes } = req.body;
    const validActions = { approve: 'approved', reject: 'rejected', request_changes: 'changes_requested' };
    if (!validActions[action]) return error(res, 'Invalid action', 400);

    let auditAction = action;
    let overrideNote = null;

    const { rows: [event] } = await client.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event) return error(res, 'Event not found', 404);
    if (event.status !== 'submitted') return error(res, 'Only submitted events can be reviewed', 400);

    const newStatus = validActions[action];
    const override  = req.body.override === true;
    const managerId = req.user.id;
    const isAdmin   = req.user.role === 'admin';

    // ── Determine which space(s) this manager is responsible for in this event ──
    // Admin can act on all spaces. Ops manager acts only on their assigned spaces.
    let mySpaceIds = null;   // null = all (admin)
    if (!isAdmin) {
      const { rows: myAreas } = await client.query(
        `SELECT maa.space_id FROM manager_area_assignments maa
         WHERE maa.manager_id = $1 AND maa.is_active = TRUE
           AND (maa.space_id = $2
                OR EXISTS (
                  SELECT 1 FROM event_space_requests esr_r
                  WHERE esr_r.event_id = $3 AND esr_r.space_id = maa.space_id
                ))`,
        [managerId, event.space_id, event.id]
      );
      mySpaceIds = myAreas.map(r => r.space_id);
    }

    // ── Load all space requests for this event ─────────────────────────────────
    const { rows: allSpaceReqs } = await client.query(
      `SELECT esr.*, s.name AS space_name FROM event_space_requests esr
       JOIN spaces s ON s.id = esr.space_id
       WHERE esr.event_id = $1`,
      [event.id]
    );

    const isPrimaryManager = isAdmin || (mySpaceIds && mySpaceIds.includes(event.space_id));
    const mySpaceReqs = mySpaceIds
      ? allSpaceReqs.filter(sr => mySpaceIds.includes(sr.space_id))
      : allSpaceReqs;

    // ── REJECT or REQUEST CHANGES ─────────────────────────────────────────────
    if (action === 'reject' || action === 'request_changes') {
      if (!notes || notes.trim().length < 5) {
        await client.query('ROLLBACK');
        return error(res, 'A reason of at least 5 characters is required', 400);
      }

      const spaceStatus = action === 'reject' ? 'rejected' : 'changes_requested';

      if (!isPrimaryManager) {
        // ── ADDITIONAL-SPACE MANAGER: marks only their own space request ────────
        // Does NOT touch events.status — the event stays 'submitted'.
        // The primary manager will see the rejection and decide what to send to the organiser.
        for (const sr of mySpaceReqs) {
          await client.query(
            `UPDATE event_space_requests
             SET status=$1, reviewed_by=$2, reviewed_at=NOW(), review_notes=$3
             WHERE id=$4`,
            [spaceStatus, managerId, notes, sr.id]
          );
        }
        await logAudit(
          client, event.id, managerId,
          'space_' + action,
          null, null,
          mySpaceReqs.map(s => s.space_name).join(', ') + ': ' + notes
        );
        await client.query('COMMIT');

        // Notify the PRIMARY space manager so they know and can act
        await notifyAreaManagers(
          event.space_id,
          'changes_requested',
          action === 'reject'
            ? 'Additional Space Rejected — Action Needed'
            : 'Changes Requested for Additional Space',
          `"${event.title}": ${mySpaceReqs.map(s => s.space_name).join(', ')} ` +
          `${action === 'reject' ? 'was rejected' : 'has changes requested'}. ` +
          `Reason: ${notes}. Please review and decide whether to request changes from the organiser.`,
          event.id
        );

        return success(res, {
          message: action === 'reject'
            ? 'Your space(s) marked as rejected. The primary space manager has been notified and will decide how to proceed with the organiser.'
            : 'Changes requested for your space(s). The primary space manager has been notified.',
        });

      } else {
        // ── PRIMARY MANAGER (or admin): escalates event status to organiser ────
        // Also mark their own space requests
        for (const sr of mySpaceReqs) {
          await client.query(
            `UPDATE event_space_requests
             SET status=$1, reviewed_by=$2, reviewed_at=NOW(), review_notes=$3
             WHERE id=$4`,
            [spaceStatus, managerId, notes, sr.id]
          );
        }

        // Build a comprehensive message combining primary notes + any additional rejections
        const rejectedAdditional = allSpaceReqs.filter(
          sr => sr.space_id !== event.space_id &&
                (sr.status === 'rejected' || sr.status === 'changes_requested')
        );
        let fullNotes = notes;
        if (rejectedAdditional.length > 0) {
          fullNotes += '\n\nAdditional space issues:\n' +
            rejectedAdditional.map(sr =>
              `- ${sr.space_name}: ${sr.review_notes || sr.status}`
            ).join('\n');
        }

        await client.query(
          `UPDATE events SET status=$1, reviewed_by=$2, reviewed_at=NOW(), review_notes=$3 WHERE id=$4`,
          [newStatus, managerId, fullNotes, event.id]
        );
        await logAudit(client, event.id, managerId, action, event.status, newStatus, fullNotes);
        await client.query('COMMIT');

        const notifMsg = action === 'reject'
          ? `Your event "${event.title}" was rejected. Reason: ${fullNotes}`
          : `Changes requested for "${event.title}". Feedback: ${fullNotes}`;
        await createNotification(
          event.organiser_id,
          action === 'reject' ? 'event_rejected' : 'changes_requested',
          action === 'reject' ? 'Event Rejected' : 'Changes Requested',
          notifMsg,
          event.id
        );

        return success(res, { message: `Event ${newStatus}` });
      }
    }

    // ── APPROVE ────────────────────────────────────────────────────────────────
    if (action === 'approve') {
      // If this manager covers only additional spaces (not the primary), they approve
      // their space requests. The whole event cannot be approved until ALL spaces ok.
      const approvingAdditionalOnly = !isPrimaryManager && mySpaceReqs.length > 0;

      if (approvingAdditionalOnly) {
        // Clash-check each of their spaces, then mark them approved
        for (const sr of mySpaceReqs) {
          const srClash = await checkSpaceClash(
            sr.space_id, event.starts_at, event.ends_at,
            sr.setup_minutes, sr.teardown_minutes, event.id
          );
          if (srClash && !override) {
            await client.query('ROLLBACK');
            return error(res, `Space clash for ${sr.space_name}`, 409, {
              clashing_event: srClash, override_allowed: true,
            });
          }
          await client.query(
            `UPDATE event_space_requests
             SET status='approved', reviewed_by=$1, reviewed_at=NOW(), review_notes=$2
             WHERE id=$3`,
            [managerId, notes || null, sr.id]
          );
        }

        // Check if ALL space requests are now approved
        const { rows: stillPending } = await client.query(
          `SELECT id FROM event_space_requests WHERE event_id=$1 AND status != 'approved'`,
          [event.id]
        );

        await client.query('COMMIT');

        if (stillPending.length > 0) {
          // Some spaces still pending — event stays 'submitted', notify primary manager
          await notifyAreaManagers(
            event.space_id, 'event_submitted',
            'Space Approved — Awaiting Others',
            `Your area's space request for "${event.title}" was approved. ${stillPending.length} space request(s) still pending.`,
            event.id
          );
          return success(res, {
            message: `Your space(s) approved. The primary space manager must now give final approval once all ${allSpaceReqs.length} spaces are cleared.`,
            spaces_still_pending: stillPending.length,
          });
        } else {
          // ALL spaces approved — notify the primary space manager to give final approval
          await notifyAreaManagers(
            event.space_id, 'event_submitted',
            'All Spaces Approved — Final Approval Needed',
            `All additional space requests for "${event.title}" have been approved. You can now give final approval.`,
            event.id
          );
          return success(res, { message: 'All spaces approved. The primary space manager can now give final approval.' });
        }
      }

      // ── Primary manager (or admin) gives the FINAL approval ─────────────────
      // First check all additional space requests are approved
      const nonPrimaryReqs = allSpaceReqs.filter(sr => sr.space_id !== event.space_id);
      const blockedReqs = nonPrimaryReqs.filter(sr => sr.status !== 'approved');
      if (blockedReqs.length > 0 && !override) {
        await client.query('ROLLBACK');
        return error(res, 'Cannot approve yet — the following additional spaces are still pending or have issues', 409, {
          blocked_spaces: blockedReqs.map(sr => ({
            space_name:  sr.space_name,
            status:      sr.status,
            review_notes: sr.review_notes,
          })),
          override_allowed: true,
        });
      }

      // Run clash detection on primary space
      const spaceClash = await checkSpaceClash(
        event.space_id, event.starts_at, event.ends_at,
        event.setup_minutes, event.teardown_minutes, event.id
      );
      let recurringClashes = [];
      if (event.recurrence !== 'none') {
        recurringClashes = await checkRecurringClashes(event, client);
      }
      const { rows: eventResources } = await client.query(
        'SELECT resource_id, quantity FROM event_resources WHERE event_id=$1', [event.id]
      );
      const resourceClashes = eventResources.length
        ? await checkResourceClashes(eventResources, event.starts_at, event.ends_at,
            event.setup_minutes, event.teardown_minutes, event.id)
        : [];

      const hasConflicts = !!spaceClash || recurringClashes.length > 0 || resourceClashes.length > 0;

      if (hasConflicts && !override) {
        const slots = spaceClash
          ? await suggestFreeSlots(event.space_id, event.starts_at,
              Math.round((new Date(event.ends_at) - new Date(event.starts_at)) / 60000),
              event.setup_minutes, event.teardown_minutes)
          : [];
        await client.query('ROLLBACK');
        return error(res, 'Conflicts detected', 409, {
          clashing_event: spaceClash || null, clashing_dates: recurringClashes,
          resource_clashes: resourceClashes, suggested_slots: slots, override_allowed: true,
        });
      }

      if (hasConflicts && override) {
        if (!notes || notes.trim().length < 10) {
          await client.query('ROLLBACK');
          return error(res, 'Override requires a justification of at least 10 characters', 400);
        }
        auditAction = 'approve_override';
        overrideNote = '[OVERRIDE] Approved despite conflicts: ' + notes.trim();
      }

      const finalNotes = overrideNote || notes || null;

      // Mark primary space request approved
      await client.query(
        `UPDATE event_space_requests
         SET status='approved', reviewed_by=$1, reviewed_at=NOW()
         WHERE event_id=$2 AND space_id=$3`,
        [managerId, event.id, event.space_id]
      );

      await client.query(
        `UPDATE events SET status='approved', reviewed_by=$1, reviewed_at=NOW(), review_notes=$2 WHERE id=$3`,
        [managerId, finalNotes, event.id]
      );
      await logAudit(client, event.id, managerId, auditAction, event.status, 'approved', finalNotes);
      await client.query('COMMIT');

      await createNotification(
        event.organiser_id, 'event_approved', 'Event Approved!',
        `Your event "${event.title}" has been fully approved!`,
        event.id
      );
      return success(res, { message: `Event approved${auditAction === 'approve_override' ? ' (override)' : ''}` });
    }

  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

async function checkRecurringClashes(event, client) {
  const clashes = [];
  const duration = new Date(event.ends_at) - new Date(event.starts_at);
  const endDate  = new Date(event.recurrence_end_date);
  let cursor     = new Date(event.starts_at);

  const intervalMap = { daily: 1, weekly: 7, monthly: 30 };
  const days = intervalMap[event.recurrence];

  while (cursor <= endDate) {
    const s = cursor.toISOString();
    const e = new Date(cursor.getTime() + duration).toISOString();
    const clash = await checkSpaceClash(
      event.space_id, s, e, event.setup_minutes, event.teardown_minutes, event.id
    );
    if (clash) clashes.push({ date: s, clashing_event: clash });
    cursor = new Date(cursor.getTime() + days * 86400000);
  }
  return clashes;
}

// ─── CANCEL ───────────────────────────────────────────────────────────────────
async function cancelEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [event] } = await client.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event) return error(res, 'Event not found', 404);
    if (['completed', 'cancelled'].includes(event.status)) {
      return error(res, 'Event is already completed or cancelled', 400);
    }
    if (req.user.role === 'organiser' && event.organiser_id !== req.user.id) {
      return error(res, 'Forbidden', 403);
    }

    await client.query(`UPDATE events SET status = 'cancelled', is_public = FALSE WHERE id = $1`, [event.id]);
    await logAudit(client, event.id, req.user.id, 'cancelled', event.status, 'cancelled', req.body.reason || null);
    await client.query('COMMIT');

    // Notify organiser if someone else cancelled (admin/ops)
    if (req.user.id !== event.organiser_id) {
      await createNotification(
        event.organiser_id, 'event_cancelled',
        'Event Cancelled',
        `Your event "${event.title}" has been cancelled.`,
        event.id
      );
    }

    return success(res, { message: 'Event cancelled — space and resources released' });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

// ─── PUBLISH (approve AI text for public listing) ─────────────────────────────
async function publishEvent(req, res, next) {
  try {
    const { published_summary, published_announcement } = req.body;
    const { rows: [event] } = await pool.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event) return error(res, 'Event not found', 404);
    if (event.status !== 'approved') return error(res, 'Only approved events can be published', 400);

    await pool.query(
      `UPDATE events SET is_public = TRUE,
         published_summary = COALESCE($1, ai_summary),
         published_announcement = COALESCE($2, ai_announcement)
       WHERE id = $3`,
      [published_summary, published_announcement, event.id]
    );
    return success(res, { message: 'Event published to public listing' });
  } catch (err) { return next(err); }
}

// ─── AUDIT LOG ────────────────────────────────────────────────────────────────
async function getAuditLog(req, res, next) {
  try {
    // Organisers can only see audit log for their own events
    if (req.user.role === 'organiser') {
      const { rows: [ev] } = await pool.query('SELECT organiser_id FROM events WHERE id = $1', [req.params.id]);
      if (!ev) return error(res, 'Event not found', 404);
      if (ev.organiser_id !== req.user.id) return error(res, 'Forbidden', 403);
    }
    const { rows } = await pool.query(
      `SELECT al.*, u.name AS actor_name
       FROM event_audit_log al
       LEFT JOIN users u ON u.id = al.actor_id
       WHERE al.event_id = $1
       ORDER BY al.created_at`,
      [req.params.id]
    );
    return success(res, rows);
  } catch (err) { return next(err); }
}

// ─── COMPLETE ─────────────────────────────────────────────────────────────────
async function completeEvent(req, res, next) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [event] } = await client.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event) return error(res, 'Event not found', 404);
    if (event.status !== 'approved') return error(res, 'Only approved events can be marked complete', 400);
    await client.query(`UPDATE events SET status = 'completed' WHERE id = $1`, [event.id]);
    await logAudit(client, event.id, req.user.id, 'completed', 'approved', 'completed', null);
    await client.query('COMMIT');
    return success(res, { message: 'Event marked as completed' });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally { client.release(); }
}

// ─── DECISION BRIEF — full ops review package ────────────────────────────────
// Returns event details + live conflict analysis + resource availability + AI assessment
async function getDecisionBrief(req, res, next) {
  try {
    // Get the full event
    const q = eventQuery('WHERE e.id = $1', [req.params.id]);
    const { rows } = await pool.query(q.text, q.values);
    if (!rows[0]) return error(res, 'Event not found', 404);
    const event = rows[0];

    // Ops area check — allow if assigned to primary OR any additional space
    if (req.user.role === 'operations_manager') {
      const { rows: assigned } = await pool.query(
        `SELECT maa.space_id FROM manager_area_assignments maa
         WHERE maa.manager_id = $1 AND maa.is_active = TRUE
           AND (maa.space_id = $2
                OR EXISTS (
                  SELECT 1 FROM event_space_requests esr_b
                  WHERE esr_b.event_id = $3 AND esr_b.space_id = maa.space_id
                ))`,
        [req.user.id, event.space_id, req.params.id]
      );
      if (!assigned.length) return error(res, 'Forbidden — not assigned to this area', 403);

      // Check if this manager covers ONLY additional spaces (not the primary)
      const mySpaceIds   = assigned.map(r => r.space_id);
      const coversPrimary = mySpaceIds.includes(event.space_id);

      if (!coversPrimary) {
        // Additional-space manager: return a lightweight brief focused on their spaces
        const { rows: mySpaceReqs } = await pool.query(
          `SELECT esr.*, s.name AS space_name
           FROM event_space_requests esr
           JOIN spaces s ON s.id = esr.space_id
           WHERE esr.event_id = $1 AND esr.space_id = ANY($2::uuid[])`,
          [req.params.id, mySpaceIds]
        );

        const { rows: auditLog } = await pool.query(
          `SELECT al.*, u.name AS actor_name FROM event_audit_log al
           LEFT JOIN users u ON u.id = al.actor_id
           WHERE al.event_id = $1 ORDER BY al.created_at`,
          [req.params.id]
        );

        // Clash-check for each of their spaces
        const spaceChecks = [];
        for (const sr of mySpaceReqs) {
          const clash = await checkSpaceClash(
            sr.space_id, event.starts_at, event.ends_at,
            sr.setup_minutes, sr.teardown_minutes, event.id
          );
          spaceChecks.push({
            id: 'space_clash_' + sr.space_id,
            label: 'Space Availability: ' + sr.space_name,
            status: clash ? 'error' : 'ok',
            message: clash
              ? `Conflicts with "${clash.title}"`
              : `${sr.space_name} is available`,
            clashing_event: clash || null,
          });
        }

        const hasErrors = spaceChecks.some(c => c.status === 'error');
        return success(res, {
          event,
          checks:          spaceChecks,
          overall_status:  hasErrors ? 'error' : 'ok',
          suggested_slots: [],
          ai_assessment: {
            ai_available:   false,
            recommendation: hasErrors ? 'reject' : 'approve',
            summary: hasErrors
              ? 'Your space(s) have conflicts that must be resolved before you can approve.'
              : 'Your space(s) are available. You can approve your area now.',
            key_points: [],
          },
          audit_log:       auditLog,
          can_approve:     !hasErrors,
          can_override:    true,
          my_space_requests: mySpaceReqs,
          is_additional_only_manager: true,
        });
      }
    }

    const checks = [];

    // ── 1. Attendance vs capacity ──────────────────────────────────────────────
    const { rows: [layout] } = await pool.query(
      'SELECT capacity, name FROM layouts WHERE id = $1', [event.layout_id]
    );
    const attendancePct = layout ? Math.round((event.expected_attendance / layout.capacity) * 100) : 0;
    checks.push({
      id: 'capacity',
      label: 'Layout Capacity',
      status: event.expected_attendance > (layout?.capacity || 0) ? 'error' :
              attendancePct > 90 ? 'warning' : 'ok',
      message: layout
        ? `${event.expected_attendance.toLocaleString()} attendees / ${layout.capacity.toLocaleString()} capacity (${attendancePct}%)`
        : 'Layout not found',
      detail: attendancePct > 90 && attendancePct <= 100
        ? 'Near full capacity — consider overflow arrangements.'
        : null,
    });

    // ── 2. Space clashes — primary + ALL additional space requests ────────────
    const spaceClash = await checkSpaceClash(
      event.space_id, event.starts_at, event.ends_at,
      event.setup_minutes, event.teardown_minutes, event.id
    );
    checks.push({
      id: 'space_clash',
      label: `Space Availability: ${event.space?.name}`,
      status: spaceClash ? 'error' : 'ok',
      message: spaceClash
        ? `Conflicts with "${spaceClash.title}" (${new Date(spaceClash.starts_at).toLocaleString('en-GB')} to ${new Date(spaceClash.ends_at).toLocaleString('en-GB')})`
        : `${event.space?.name} is available (incl. ${event.setup_minutes}min setup + ${event.teardown_minutes}min teardown)`,
      clashing_event: spaceClash || null,
    });

    // Check additional space requests
    const additionalSpaceClashes = [];
    const spaceReqs = (event.space_requests || []).filter(sr => sr.space_id !== event.space_id);
    for (const sr of spaceReqs) {
      const srClash = await checkSpaceClash(
        sr.space_id, event.starts_at, event.ends_at,
        sr.setup_minutes || event.setup_minutes, sr.teardown_minutes || event.teardown_minutes,
        event.id
      );
      additionalSpaceClashes.push({
        space_id: sr.space_id,
        space_name: sr.space_name,
        layout_name: sr.layout_name,
        layout_capacity: sr.layout_capacity,
        expected_attendance: sr.expected_attendance,
        parking_spaces_requested: sr.parking_spaces_requested,
        clash: srClash,
        status: srClash ? 'error' : 'ok',
        message: srClash
          ? `${sr.space_name}: conflicts with "${srClash.title}"`
          : `${sr.space_name}: available`,
      });
    }
    if (additionalSpaceClashes.length) {
      const anyClash = additionalSpaceClashes.some(a => a.status === 'error');
      checks.push({
        id: 'additional_spaces',
        label: 'Additional Spaces',
        status: anyClash ? 'error' : 'ok',
        message: anyClash
          ? `${additionalSpaceClashes.filter(a => a.status === 'error').length} of ${additionalSpaceClashes.length} additional space(s) have conflicts`
          : `All ${additionalSpaceClashes.length} additional space(s) are available`,
        additional_space_checks: additionalSpaceClashes,
      });
    }

    // ── 3. Resource availability (canonical calc from clashDetection) ────────
    const requestedResources = (event.resources || []).map(r => ({
      resource_id: r.resource_id, quantity: r.quantity,
    }));
    const resourceChecks = await resourceAvailabilityDetails(
      requestedResources, event.starts_at, event.ends_at,
      event.setup_minutes, event.teardown_minutes, event.id
    );
    for (const d of resourceChecks) d.requested_qty = d.requested; // keep field names stable for UI

    const resourceStatus = resourceChecks.some(r => r.status === 'error')   ? 'error'
                         : resourceChecks.some(r => r.status === 'warning') ? 'warning' : 'ok';
    checks.push({
      id: 'resources',
      label: 'Resource Availability',
      status: resourceStatus,
      message: resourceChecks.length === 0
        ? 'No resources requested'
        : resourceStatus === 'ok'
          ? 'All requested resources are available'
          : 'Some resources have availability issues',
      resource_checks: resourceChecks,
    });

    // ── 4. Opening hours ───────────────────────────────────────────────────────
    const { rows: [space] } = await pool.query(
      'SELECT opens_at, closes_at FROM spaces WHERE id = $1', [event.space_id]
    );
    if (space) {
      // Convert to Asia/Dubai time for comparison
      const eventStartDubai = new Date(event.starts_at).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit'
      });
      const eventEndDubai = new Date(event.ends_at).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit'
      });
      checks.push({
        id: 'opening_hours',
        label: 'Opening Hours',
        status: 'ok',
        message: `Space open ${space.opens_at}–${space.closes_at} (Asia/Dubai). Event: ${eventStartDubai}–${eventEndDubai}`,
      });
    }

    // ── 5. Recurring clash check ───────────────────────────────────────────────
    if (event.recurrence !== 'none') {
      const fakeEvent = {
        space_id: event.space_id,
        starts_at: event.starts_at,
        ends_at:   event.ends_at,
        setup_minutes: event.setup_minutes,
        teardown_minutes: event.teardown_minutes,
        recurrence: event.recurrence,
        recurrence_end_date: event.recurrence_end_date,
        id: event.id,
      };
      const recurringClashes = await checkRecurringClashes(fakeEvent, pool);
      checks.push({
        id: 'recurring',
        label: 'Recurring Event Clashes',
        status: recurringClashes.length ? 'error' : 'ok',
        message: recurringClashes.length
          ? `${recurringClashes.length} occurrence(s) clash with existing bookings`
          : `All ${event.recurrence} occurrences until ${event.recurrence_end_date} are clear`,
        clashing_dates: recurringClashes,
      });
    }

    // ── 6. Suggest free slots (if any space clash) ────────────────────────────
    let suggestedSlots = [];
    // Find the first clashing space and suggest slots for it
    const anySpaceClash = spaceClash || (additionalSpaceClashes.find(a => a.clash)?.clash);
    const clashingSpaceId = spaceClash ? event.space_id
      : additionalSpaceClashes.find(a => a.clash)?.space_id;

    if (anySpaceClash && clashingSpaceId) {
      const durationMin = Math.round(
        (new Date(event.ends_at) - new Date(event.starts_at)) / 60000
      );
      suggestedSlots = await suggestFreeSlots(
        clashingSpaceId, event.starts_at, durationMin,
        event.setup_minutes, event.teardown_minutes
      );
    }

    // ── 7. AI operational assessment ──────────────────────────────────────────
    let aiAssessment = null;
    try {
      const { generateDecisionAssessment } = require('../services/aiService');
      if (generateDecisionAssessment) {
        aiAssessment = await generateDecisionAssessment(event, checks, suggestedSlots);
      }
    } catch {}

    // Rule-based fallback if AI unavailable
    if (!aiAssessment) {
      const hasErrors   = checks.some(c => c.status === 'error');
      const hasWarnings = checks.some(c => c.status === 'warning');
      aiAssessment = {
        ai_available:    false,
        recommendation:  hasErrors ? 'reject' : hasWarnings ? 'review_carefully' : 'approve',
        summary: hasErrors
          ? `This request has ${checks.filter(c => c.status === 'error').length} blocking issue(s) that must be resolved before approval.`
          : hasWarnings
            ? 'Request is conditionally suitable. Review the warnings before approving.'
            : 'All checks passed. This event appears ready for approval.',
        key_points: checks.filter(c => c.status !== 'ok').map(c => c.message),
      };
    }

    // ── 8. Audit history ──────────────────────────────────────────────────────
    const { rows: auditLog } = await pool.query(
      `SELECT al.*, u.name AS actor_name
       FROM event_audit_log al
       LEFT JOIN users u ON u.id = al.actor_id
       WHERE al.event_id = $1
       ORDER BY al.created_at`,
      [event.id]
    );

    // ── Overall readiness ──────────────────────────────────────────────────────
    const overallStatus = checks.some(c => c.status === 'error')   ? 'error' :
                          checks.some(c => c.status === 'warning') ? 'warning' : 'ok';

    // Collect assigned space IDs for the responding manager (used by the frontend)
    let myAssignedSpaces = null;
    if (req.user.role === 'operations_manager') {
      const { rows: aa } = await pool.query(
        'SELECT space_id FROM manager_area_assignments WHERE manager_id=$1 AND is_active=TRUE',
        [req.user.id]
      );
      myAssignedSpaces = aa.map(r => r.space_id);
    }

    return success(res, {
      event,
      checks,
      overall_status:  overallStatus,
      suggested_slots: suggestedSlots,
      ai_assessment:   aiAssessment,
      audit_log:       auditLog,
      can_approve:     overallStatus !== 'error',
      can_override:    true,
      is_additional_only_manager: false,
      my_assigned_spaces: myAssignedSpaces,
    });
  } catch (err) { return next(err); }
}

// helper used by getDecisionBrief
async function checkRecurringClashes(event, dbPool) {
  const clashes = [];
  const duration = new Date(event.ends_at) - new Date(event.starts_at);
  const endDate  = new Date(event.recurrence_end_date);
  let cursor     = new Date(event.starts_at);
  const intervalDays = { daily: 1, weekly: 7, monthly: 30 };
  const days = intervalDays[event.recurrence];
  while (cursor <= endDate) {
    const s = cursor.toISOString();
    const e = new Date(cursor.getTime() + duration).toISOString();
    const clash = await checkSpaceClash(event.space_id, s, e, event.setup_minutes, event.teardown_minutes, event.id);
    if (clash) clashes.push({ date: s, clashing_event: clash });
    cursor = new Date(cursor.getTime() + days * 86400000);
    if (cursor > new Date(Date.now() + 365 * 86400000)) break;
  }
  return clashes;
}

module.exports = {
  listEvents, getEvent, createEvent, updateEvent,
  submitEvent, reviewEvent, cancelEvent, publishEvent, getAuditLog, completeEvent,
  getDecisionBrief,
};
