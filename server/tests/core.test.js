/**
 * VenueSync — Core business logic tests
 * Covers: response helpers, clash detection logic, event status rules, resource availability.
 * No external DB connection needed — the DB layer is mocked.
 * Run: npm test
 */

// ── Mock the DB pool before importing anything that uses it ───────────────────
const mockQuery = jest.fn();
jest.mock('../src/config/database', () => ({ query: mockQuery }));

const { success, error }  = require('../src/utils/response');
const { checkSpaceClash, resourceAvailabilityDetails, checkResourceClashes, suggestFreeSlots }
  = require('../src/utils/clashDetection');

// Reusable mock response object
function mockRes() {
  const res = {};
  res.status = jest.fn().mockReturnValue(res);
  res.json   = jest.fn().mockReturnValue(res);
  return res;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Response helpers
// ─────────────────────────────────────────────────────────────────────────────
describe('Response helpers', () => {
  it('success() sends 200 with success:true by default', () => {
    const res = mockRes();
    success(res, { id: 1 });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { id: 1 } });
  });

  it('success() respects a custom status code', () => {
    const res = mockRes();
    success(res, {}, 201);
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it('error() sends 500 with success:false by default', () => {
    const res = mockRes();
    error(res, 'Something broke');
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Something broke' });
  });

  it('error() sends the given status code', () => {
    const res = mockRes();
    error(res, 'Not found', 404);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('error() includes details when provided', () => {
    const res = mockRes();
    error(res, 'Conflict', 409, { clashing_event: { id: 'abc' } });
    const body = res.json.mock.calls[0][0];
    expect(body.details.clashing_event.id).toBe('abc');
  });

  it('error() omits details key when null', () => {
    const res = mockRes();
    error(res, 'Bad', 400, null);
    expect(res.json.mock.calls[0][0]).not.toHaveProperty('details');
  });

  it('error() never exposes a stack trace', () => {
    const res = mockRes();
    error(res, 'Internal error', 500);
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toMatch(/at Object\./);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Space clash detection
// ─────────────────────────────────────────────────────────────────────────────
const SPACE_ID = '00000000-0000-0000-0000-000000000001';

describe('checkSpaceClash()', () => {
  beforeEach(() => mockQuery.mockClear());

  it('returns null when no clashing event exists', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const result = await checkSpaceClash(SPACE_ID, '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60);
    expect(result).toBeNull();
  });

  it('returns the clashing event when one exists', async () => {
    const clash = { id: 'clash-id', title: 'Existing Event', starts_at: '2027-01-01T09:00:00Z', ends_at: '2027-01-01T14:00:00Z' };
    mockQuery.mockResolvedValueOnce({ rows: [clash] });
    const result = await checkSpaceClash(SPACE_ID, '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60);
    expect(result).toEqual(clash);
  });

  it('passes 6 parameters when excludeEventId is provided', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await checkSpaceClash(SPACE_ID, '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60, 'exclude-id');
    const params = mockQuery.mock.calls[0][1];
    expect(params).toHaveLength(6);
    expect(params[5]).toBe('exclude-id');
  });

  it('passes only 5 parameters when no excludeEventId given', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    await checkSpaceClash(SPACE_ID, '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60);
    expect(mockQuery.mock.calls[0][1]).toHaveLength(5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Resource availability
// ─────────────────────────────────────────────────────────────────────────────
const RES_ID = '00000000-0000-0000-0000-000000000099';

describe('resourceAvailabilityDetails()', () => {
  beforeEach(() => mockQuery.mockClear());

  it('status is ok when enough resources are free', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Security', total_quantity: '50', is_active: true, booked: '10' }],
    });
    const result = await resourceAvailabilityDetails(
      [{ resource_id: RES_ID, quantity: 5 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result[0].status).toBe('ok');
    expect(result[0].available).toBe(40);
    expect(result[0].requested).toBe(5);
  });

  it('status is error when requested > available', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Security', total_quantity: '10', is_active: true, booked: '8' }],
    });
    const result = await resourceAvailabilityDetails(
      [{ resource_id: RES_ID, quantity: 5 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result[0].status).toBe('error');
    expect(result[0].available).toBe(2);
  });

  it('status is warning when request uses more than 80% of remaining', async () => {
    // available=10, requested=9 → 90% → warning
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Medical', total_quantity: '10', is_active: true, booked: '0' }],
    });
    const result = await resourceAvailabilityDetails(
      [{ resource_id: RES_ID, quantity: 9 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result[0].status).toBe('warning');
  });

  it('available = total - booked', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Barriers', total_quantity: '100', is_active: true, booked: '37' }],
    });
    const result = await resourceAvailabilityDetails(
      [{ resource_id: RES_ID, quantity: 10 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result[0].total).toBe(100);
    expect(result[0].booked).toBe(37);
    expect(result[0].available).toBe(63);
  });

  it('returns empty array when resource not found in DB', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [] });
    const result = await resourceAvailabilityDetails(
      [{ resource_id: RES_ID, quantity: 5 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. checkResourceClashes — only errors block, not warnings
// ─────────────────────────────────────────────────────────────────────────────
describe('checkResourceClashes()', () => {
  beforeEach(() => mockQuery.mockClear());

  it('returns empty array when all resources are available', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Security', total_quantity: '50', is_active: true, booked: '0' }],
    });
    const result = await checkResourceClashes(
      [{ resource_id: RES_ID, quantity: 5 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result).toHaveLength(0);
  });

  it('returns clashing resource when quantity exceeds availability', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Security', total_quantity: '10', is_active: true, booked: '8' }],
    });
    const result = await checkResourceClashes(
      [{ resource_id: RES_ID, quantity: 5 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result).toHaveLength(1);
    expect(result[0].requested).toBe(5);
    expect(result[0].available).toBe(2);
  });

  it('warning-status resources do NOT block (not returned)', async () => {
    // available=10, requested=9 → warning only
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: RES_ID, name: 'Medical', total_quantity: '10', is_active: true, booked: '0' }],
    });
    const result = await checkResourceClashes(
      [{ resource_id: RES_ID, quantity: 9 }], '2027-01-01T10:00:00Z', '2027-01-01T13:00:00Z', 60, 60
    );
    expect(result).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. suggestFreeSlots
// ─────────────────────────────────────────────────────────────────────────────
describe('suggestFreeSlots()', () => {
  beforeEach(() => mockQuery.mockClear());

  it('returns the requested start when no clash exists', async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    const start = '2027-06-01T10:00:00Z';
    const slots = await suggestFreeSlots(SPACE_ID, start, 120, 60, 60);
    expect(slots.length).toBeGreaterThan(0);
    // First slot should start at or very near the requested time
    expect(Math.abs(new Date(slots[0].starts_at) - new Date(start))).toBeLessThan(5000);
  });

  it('returns no more than 3 slots', async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    const slots = await suggestFreeSlots(SPACE_ID, '2027-06-02T10:00:00Z', 60, 30, 30);
    expect(slots.length).toBeLessThanOrEqual(3);
  });

  it('each slot ends after it starts', async () => {
    mockQuery.mockResolvedValue({ rows: [] });
    const slots = await suggestFreeSlots(SPACE_ID, '2027-06-03T10:00:00Z', 120, 60, 60);
    slots.forEach(s => {
      expect(new Date(s.ends_at) > new Date(s.starts_at)).toBe(true);
    });
  });
});
