const pool = require('../config/database');

/**
 * Check if a space is already booked (including setup/teardown) for the given window.
 * Returns the clashing event or null.
 */
async function checkSpaceClash(spaceId, startsAt, endsAt, setupMin, teardownMin, excludeEventId = null) {
  const windowStart = `($1::timestamptz - ($4 || ' minutes')::interval)`;
  const windowEnd   = `($2::timestamptz + ($5 || ' minutes')::interval)`;

  const { rows } = await pool.query(
    `SELECT e.id, e.title, e.starts_at, e.ends_at
     FROM events e
     WHERE e.space_id = $3
       AND e.status = 'approved'
       AND (${windowStart}, ${windowEnd}) OVERLAPS
           (e.starts_at - (e.setup_minutes    || ' minutes')::interval,
            e.ends_at   + (e.teardown_minutes || ' minutes')::interval)
       ${excludeEventId ? 'AND e.id != $6' : ''}
     LIMIT 1`,
    excludeEventId
      ? [startsAt, endsAt, spaceId, setupMin, teardownMin, excludeEventId]
      : [startsAt, endsAt, spaceId, setupMin, teardownMin]
  );
  return rows[0] || null;
}

/**
 * Single source of truth for resource availability in a time window.
 *
 * For every requested resource it sums the quantities held by APPROVED events
 * whose reserved window (event time + that event's own setup/teardown buffers)
 * overlaps the requested window (requested time + requested buffers), excluding
 * the event under review. Returns one detail row per requested resource:
 *
 *   { resource_id, name, total, booked, available, requested,
 *     status: 'ok' | 'warning' | 'error', message }
 *
 * status is 'error' when requested > available (blocking clash), 'warning' when
 * the request consumes more than 80% of what remains, otherwise 'ok'.
 */
async function resourceAvailabilityDetails(resources, startsAt, endsAt, setupMin, teardownMin, excludeEventId = null) {
  const details = [];
  for (const { resource_id, quantity } of resources) {
    const { rows } = await pool.query(
      `SELECT r.id, r.name, r.total_quantity, r.is_active,
              COALESCE(SUM(er.quantity)
                FILTER (WHERE e.id IS NOT NULL), 0) AS booked
       FROM resources r
       LEFT JOIN event_resources er ON er.resource_id = r.id
       LEFT JOIN events e ON e.id = er.event_id
         AND e.status = 'approved'
         AND ($2::timestamptz - ($4 || ' minutes')::interval,
              $3::timestamptz + ($5 || ' minutes')::interval) OVERLAPS
             (e.starts_at - (e.setup_minutes    || ' minutes')::interval,
              e.ends_at   + (e.teardown_minutes || ' minutes')::interval)
         ${excludeEventId ? 'AND e.id != $6' : ''}
       WHERE r.id = $1
       GROUP BY r.id, r.name, r.total_quantity, r.is_active`,
      excludeEventId
        ? [resource_id, startsAt, endsAt, setupMin, teardownMin, excludeEventId]
        : [resource_id, startsAt, endsAt, setupMin, teardownMin]
    );
    const row = rows[0];
    if (!row) continue;

    const total    = parseInt(row.total_quantity, 10);
    const booked   = parseInt(row.booked, 10);
    const availabe = total - booked;                    // available BEFORE this request
    const requested = parseInt(quantity, 10);

    let status = 'ok';
    let message;
    if (requested > availabe) {
      status = 'error';
      message = `Insufficient — needs ${requested}, only ${availabe} free (${booked} of ${total} already reserved in this window)`;
    } else if (requested > availabe * 0.8 && availabe > 0) {
      status = 'warning';
      message = `Tight — ${requested} requested of ${availabe} free (${booked} of ${total} reserved in this window)`;
    } else {
      message = `Available — ${requested} requested, ${availabe} free (${booked} of ${total} reserved in this window)`;
    }

    details.push({
      resource_id,
      name: row.name,
      total, booked, available: availabe, requested,
      is_active: row.is_active,
      status, message,
    });
  }
  return details;
}

/**
 * Blocking resource clashes for a proposed booking.
 * Derived from resourceAvailabilityDetails so the brief and the approval path
 * can never disagree about availability.
 */
async function checkResourceClashes(resources, startsAt, endsAt, setupMin, teardownMin, excludeEventId = null) {
  const details = await resourceAvailabilityDetails(resources, startsAt, endsAt, setupMin, teardownMin, excludeEventId);
  return details
    .filter(d => d.status === 'error')
    .map(d => ({
      resource_id: d.resource_id, name: d.name,
      requested: d.requested, available: d.available, booked: d.booked, total: d.total,
      message: d.message,
    }));
}

/**
 * Suggest next free slots for a space starting from the requested time.
 */
async function suggestFreeSlots(spaceId, startsAt, durationMinutes, setupMin, teardownMin) {
  const slots = [];
  let cursor = new Date(startsAt);
  const totalBuffer = durationMinutes + setupMin + teardownMin;

  while (slots.length < 3) {
    const endsAt = new Date(cursor.getTime() + durationMinutes * 60000);
    const clash = await checkSpaceClash(spaceId, cursor.toISOString(), endsAt.toISOString(), setupMin, teardownMin);
    if (!clash) {
      slots.push({ starts_at: cursor.toISOString(), ends_at: endsAt.toISOString() });
      cursor = new Date(endsAt.getTime() + (teardownMin + setupMin + 30) * 60000);
    } else {
      cursor = new Date(new Date(clash.ends_at).getTime() + (teardownMin + setupMin + 30) * 60000);
    }
    if (cursor > new Date(Date.now() + 90 * 86400000)) break;
  }
  return slots;
}

module.exports = { checkSpaceClash, checkResourceClashes, suggestFreeSlots, resourceAvailabilityDetails };
