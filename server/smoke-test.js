require('dotenv').config();
const http = require('http');

const BASE = 'http://localhost:5000/api';

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const opts = {
      method,
      hostname: 'localhost',
      port: 5000,
      path: `/api${path}`,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(payload && { 'Content-Length': Buffer.byteLength(payload) }),
      },
    };
    const r = http.request(opts, res => {
      let data = '';
      res.on('data', c => (data += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function run() {
  let pass = 0, fail = 0;

  function check(label, condition, detail = '') {
    if (condition) { console.log(`  ✓ ${label}`); pass++; }
    else           { console.log(`  ✗ ${label}${detail ? ' — ' + detail : ''}`); fail++; }
  }

  // 1. Health
  console.log('\n── Health ──');
  const h = await req('GET', '/health');
  check('GET /health 200', h.status === 200);
  check('database connected', h.body.data?.database === 'connected');

  // 2. Auth — login
  console.log('\n── Auth ──');
  const login = await req('POST', '/auth/login', { email: 'admin@venuesync.com', password: 'Admin@1234' });
  check('POST /auth/login 200', login.status === 200);
  check('returns accessToken', !!login.body.data?.accessToken);
  const token = login.body.data?.accessToken;
  const refreshToken = login.body.data?.refreshToken;

  // 3. Auth — me
  const me = await req('GET', '/auth/me', null, token);
  check('GET /auth/me 200', me.status === 200);
  check('role is admin', me.body.data?.role === 'admin');

  // 4. Auth — refresh
  const ref = await req('POST', '/auth/refresh', { refreshToken });
  check('POST /auth/refresh 200', ref.status === 200);
  check('returns new accessToken', !!ref.body.data?.accessToken);

  // 5. Auth — bad login
  const badLogin = await req('POST', '/auth/login', { email: 'admin@venuesync.com', password: 'wrongpass' });
  check('bad login returns 401', badLogin.status === 401);

  // 6. Spaces
  console.log('\n── Spaces ──');
  const spaces = await req('GET', '/spaces', null, token);
  check('GET /spaces 200', spaces.status === 200);
  check('returns array', Array.isArray(spaces.body.data));
  check('has Main Arena', spaces.body.data?.some(s => s.name === 'Main Arena'));
  check('layouts included', spaces.body.data?.[0]?.layouts !== undefined);

  // 7. Resources
  console.log('\n── Resources ──');
  const res = await req('GET', '/resources', null, token);
  check('GET /resources 200', res.status === 200);
  check('has staff resources', res.body.data?.some(r => r.type === 'staff'));
  check('has equipment resources', res.body.data?.some(r => r.type === 'equipment'));

  // 8. Events
  console.log('\n── Events ──');
  const events = await req('GET', '/events', null, token);
  check('GET /events 200', events.status === 200);
  check('returns array', Array.isArray(events.body.data));

  // 9. Dashboard
  console.log('\n── Dashboard ──');
  const dash = await req('GET', '/dashboard', null, token);
  check('GET /dashboard 200', dash.status === 200);
  check('has pending_approvals', Array.isArray(dash.body.data?.pending_approvals));
  check('has space_utilisation', Array.isArray(dash.body.data?.space_utilisation));
  check('has resource_load_today', Array.isArray(dash.body.data?.resource_load_today));

  // 10. Calendar
  console.log('\n── Calendar ──');
  const today = new Date().toISOString().slice(0, 10);
  const cal = await req('GET', `/calendar?view=week&date=${today}`, null, token);
  check('GET /calendar?view=week 200', cal.status === 200);
  check('has events array', Array.isArray(cal.body.data?.events));

  const calMonth = await req('GET', `/calendar?view=month&date=${today}`, null, token);
  check('GET /calendar?view=month 200', calMonth.status === 200);

  const calDay = await req('GET', `/calendar?view=day&date=${today}`, null, token);
  check('GET /calendar?view=day 200', calDay.status === 200);

  // 11. Public events (no auth)
  console.log('\n── Public ──');
  const pub = await req('GET', '/public/events');
  check('GET /public/events 200 (no auth)', pub.status === 200);
  check('returns array', Array.isArray(pub.body.data));

  // 12. RBAC — organiser cannot access dashboard
  console.log('\n── RBAC ──');
  const noAuth = await req('GET', '/dashboard');
  check('dashboard requires auth (401)', noAuth.status === 401);

  const orgReg = await req('POST', '/auth/register', {
    name: 'Test Organiser', email: `test_${Date.now()}@test.com`, password: 'Test@1234',
  });
  check('register new organiser 201', orgReg.status === 201);
  const orgToken = orgReg.body.data?.accessToken;

  const orgDash = await req('GET', '/dashboard', null, orgToken);
  check('organiser cannot access dashboard (403)', orgDash.status === 403);

  const orgSpaces = await req('GET', '/spaces', null, orgToken);
  check('organiser can view spaces (200)', orgSpaces.status === 200);

  // 13. Create event (organiser)
  console.log('\n── Event Workflow ──');
  const spaceId  = spaces.body.data?.find(s => s.name === 'Main Arena')?.id;
  const layoutId = spaces.body.data?.find(s => s.name === 'Main Arena')?.layouts?.find(l => l.name === 'Concert')?.id;

  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const startsAt = new Date(future); startsAt.setUTCHours(14, 0, 0, 0);
  const endsAt   = new Date(future); endsAt.setUTCHours(22, 0, 0, 0);

  const createEvt = await req('POST', '/events', {
    title: 'Smoke Test Concert',
    description: 'Automated smoke test event',
    space_id: spaceId,
    layout_id: layoutId,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    setup_minutes: 60,
    teardown_minutes: 60,
    expected_attendance: 5000,
    recurrence: 'none',
  }, orgToken);
  check('POST /events creates draft (201)', createEvt.status === 201);
  check('status is draft', createEvt.body.data?.status === 'draft');
  const eventId = createEvt.body.data?.id;

  // Submit
  const submit = await req('POST', `/events/${eventId}/submit`, {}, orgToken);
  check('POST /events/:id/submit 200', submit.status === 200);

  // Verify submitted
  const getEvt = await req('GET', `/events/${eventId}`, null, token);
  check('event status is submitted', getEvt.body.data?.status === 'submitted');

  // Approve
  const approve = await req('POST', `/events/${eventId}/review`, { action: 'approve', notes: 'Looks good' }, token);
  check('POST /events/:id/review approve 200', approve.status === 200);

  // Verify approved
  const getApproved = await req('GET', `/events/${eventId}`, null, token);
  check('event status is approved', getApproved.body.data?.status === 'approved');

  // Audit log
  const audit = await req('GET', `/events/${eventId}/audit`, null, token);
  check('GET /events/:id/audit 200', audit.status === 200);
  check('audit has entries', audit.body.data?.length >= 3);

  // Cancel
  const cancel = await req('POST', `/events/${eventId}/cancel`, {}, token);
  check('POST /events/:id/cancel 200', cancel.status === 200);

  // Double-booking prevention: create two events at same time/space
  console.log('\n── Clash Detection ──');
  const evt1 = await req('POST', '/events', {
    title: 'Clash Test A',
    space_id: spaceId, layout_id: layoutId,
    starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(),
    setup_minutes: 60, teardown_minutes: 60,
    expected_attendance: 1000, recurrence: 'none',
  }, orgToken);
  await req('POST', `/events/${evt1.body.data?.id}/submit`, {}, orgToken);
  await req('POST', `/events/${evt1.body.data?.id}/review`, { action: 'approve' }, token);

  const evt2 = await req('POST', '/events', {
    title: 'Clash Test B',
    space_id: spaceId, layout_id: layoutId,
    starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(),
    setup_minutes: 60, teardown_minutes: 60,
    expected_attendance: 1000, recurrence: 'none',
  }, orgToken);
  await req('POST', `/events/${evt2.body.data?.id}/submit`, {}, orgToken);
  const clashApprove = await req('POST', `/events/${evt2.body.data?.id}/review`, { action: 'approve' }, token);
  check('double-booking returns 409', clashApprove.status === 409);
  check('clash response has suggested_slots', !!clashApprove.body.details?.suggested_slots);

  // Attendance > capacity
  console.log('\n── Validation ──');
  const overCapacity = await req('POST', '/events', {
    title: 'Over Capacity Test',
    space_id: spaceId, layout_id: layoutId,
    starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString(),
    setup_minutes: 60, teardown_minutes: 60,
    expected_attendance: 99999, recurrence: 'none',
  }, orgToken);
  check('attendance > capacity returns 400', overCapacity.status === 400);

  // AI endpoints
  console.log('\n── AI ──');
  const aiSlots = await req('POST', '/ai/suggest-slots', {
    space_id: spaceId,
    starts_at: startsAt.toISOString(),
    ends_at: endsAt.toISOString(),
    setup_minutes: 60,
    teardown_minutes: 60,
  }, token);
  check('POST /ai/suggest-slots 200', aiSlots.status === 200);
  check('returns slots array', Array.isArray(aiSlots.body.data?.slots));

  const aiEst = await req('POST', '/ai/estimate-resources', {
    event_type: 'Concert',
    expected_attendance: 10000,
  }, token);
  check('POST /ai/estimate-resources 200', aiEst.status === 200);
  check('returns estimates array', Array.isArray(aiEst.body.data?.estimates));

  // Summary
  console.log(`\n${'─'.repeat(40)}`);
  console.log(`Results: ${pass} passed, ${fail} failed`);
  if (fail === 0) console.log('✅ All smoke tests passed!');
  else console.log('❌ Some tests failed — see above.');
  process.exit(fail > 0 ? 1 : 0);
}

run().catch(err => { console.error('Fatal:', err.message); process.exit(1); });
