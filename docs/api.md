# VenueSync REST API Reference

Base URL:

| Environment | Base URL |
|---|---|
| Local development | `http://localhost:5000/api` |
| Production | `https://venuesync-api.onrender.com/api` |

The frontend selects the correct base automatically (local checkout talks to the local server; deployed origins talk to Render).

---

## Conventions

**Authentication** — protected endpoints require a bearer token:

```
Authorization: Bearer <accessToken>
```

Tokens come from `POST /auth/login`, `POST /auth/register` or the Google callback, and expire after 15 minutes. The client transparently exchanges its refresh token via `POST /auth/refresh` on a 401.

**Response envelope** — every endpoint returns exactly one of two shapes:

```jsonc
// success
{ "success": true,  "data": … }

// failure
{ "success": false, "message": "Human-readable reason", "details": { … } }   // details optional
```

**Status codes**

| Code | Meaning in VenueSync |
|---|---|
| `200 OK` | Read or action succeeded |
| `201 Created` | Register / create event / allocation / poster succeeded |
| `400 Bad Request` | Validation failed — missing fields, attendance above capacity, layout belongs to another space, invalid action or transition |
| `401 Unauthorized` | Missing, malformed, expired or tampered token |
| `403 Forbidden` | Role not permitted, organiser touching another organiser's event, ops manager outside their assigned areas |
| `404 Not Found` | Unknown id or route |
| `409 Conflict` | Booking clash, duplicate email, space allocation blocked by unapproved additional spaces |
| `500 Internal Server Error` | Unexpected failure — no stack traces are exposed |

**Roles** — `admin`, `operations_manager`, `organiser`. The table below marks the strongest role each endpoint requires; `✓` means required, `—` means the endpoint is public.

---

## Authentication

| Method | Path | Public | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | — (anyone) | Self-register as an organiser |
| `POST` | `/auth/login` | — | Email/password sign-in; returns tokens |
| `POST` | `/auth/refresh` | — | Rotate the refresh token, mint a new access token |
| `POST` | `/auth/logout` | — | Revoke a refresh token |
| `GET`  | `/auth/me` | token | Current user |
| `GET`  | `/auth/google` | — | Start Google OAuth |
| `GET`  | `/auth/google/callback` | — | Finish Google OAuth; redirects to the frontend with tokens |

### `POST /auth/login`

```json
{ "email": "admin@venuesync.com", "password": "Admin@1234" }
```

```json
{
  "success": true,
  "data": {
    "user": { "id": "…", "email": "admin@venuesync.com", "name": "Arena Admin", "role": "admin", "is_active": true },
    "accessToken": "eyJhbGciOi…",
    "refreshToken": "…"
  }
}
```

Errors: `401` invalid credentials; `400` OAuth-only account (`"Use OAuth to sign in"`); `409` duplicate email on register.

---

## Events

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/events` | token | List events — role-scoped: organiser sees own, ops manager sees assigned areas (primary **or** additional), admin sees all. Query filters: `status`, `space_id`, `organiser_id`, `from`, `to` |
| `POST` | `/events` | organiser | Create a draft event, optionally with additional spaces and resources |
| `GET` | `/events/:id` | token | Full event detail incl. `space_requests` and `resources` |
| `PATCH` | `/events/:id` | owner/ops/admin | Edit a draft or changes-requested event |
| `POST` | `/events/:id/submit` | owner/ops/admin | Submit for approval; notifies every involved area manager |
| `POST` | `/events/:id/review` | ops/admin (+area) | Approve / reject / request changes — see below |
| `POST` | `/events/:id/cancel` | owner/ops/admin | Cancel; releases space and resources |
| `POST` | `/events/:id/complete` | ops/admin (+area) | Mark an approved event completed |
| `POST` | `/events/:id/publish` | ops/admin | Publish reviewed text to the public listing |
| `POST` | `/events/:id/poster` | owner/admin | Upload poster — `multipart/form-data`, field `poster`, ≤ 8 MB, images only |
| `GET` | `/events/:id/audit` | token | Per-event audit history (owner-scoped for organisers) |
| `GET` | `/events/:id/decision-brief` | ops/admin (+area) | Complete review package — checks, slots, AI assessment, audit |

### `POST /events` — request body

```jsonc
{
  "title": "Regional Basketball Championship",
  "description": "Semi-final and final with fan zone.",
  "space_id": "…",                 // primary space (required)
  "layout_id": "…",                // layout inside that space (required)
  "starts_at": "2027-03-14T18:00:00.000Z",
  "ends_at":   "2027-03-14T23:00:00.000Z",   // must be after starts_at
  "setup_minutes": 90,
  "teardown_minutes": 60,
  "expected_attendance": 10000,    // must be ≤ layout capacity
  "recurrence": "none",            // none | daily | weekly | monthly
  "recurrence_end_date": null,
  "resources": [                  // quantities clamped to catalogue maximums
    { "resource_id": "…", "quantity": 15 }
  ],
  "additional_spaces": [          // optional extra spaces, each with its own layout
    {
      "space_id": "…",            // e.g. Parking Zone North
      "layout_id": "…",
      "expected_attendance": 0,   // 0 is valid for parking-only requests
      "parking_spaces_requested": 150
    }
  ]
}
```

`201` returns the draft row. `400` when the layout does not belong to the space, attendance exceeds capacity, or times are invalid.

### `POST /events/:id/review` — body and outcomes

```jsonc
{ "action": "approve" }                                   // plain approval
{ "action": "approve", "override": true,
  "notes": "Client contractually locked to this date." }  // override (notes ≥ 10 chars, audited)
{ "action": "reject",          "notes": "…" }              // notes required (≥ 5 chars)
{ "action": "request_changes", "notes": "…" }              // notes required
```

Behaviour:

- An **additional-space manager** approving/rejecting touches only their rows in `event_space_requests`; the event stays `submitted`, and the primary manager is notified. The response includes `spaces_still_pending`.
- The **primary manager** may approve the whole event only once every additional space request is approved — otherwise:

```json
{
  "success": false,
  "message": "Cannot approve yet — the following additional spaces are still pending or have issues",
  "details": {
    "blocked_spaces": [
      { "space_name": "Parking Zone North", "status": "pending", "review_notes": null }
    ],
    "override_allowed": true
  }
}
```

- Clash conflicts return `409` carrying the clashing event, resource shortfalls and conflict-free `suggested_slots`.

### `GET /events/:id/decision-brief` — response shape

```jsonc
{
  "success": true,
  "data": {
    "event": { …full event incl. space_requests and resources… },
    "checks": [
      { "id": "capacity",        "label": "Layout Capacity",        "status": "ok",      "message": "10,000 attendees / 18,000 capacity (56%)" },
      { "id": "space_clash",     "label": "Space Availability: …", "status": "error",   "message": "Conflicts with \"…\"", "clashing_event": {…} },
      { "id": "additional_spaces","label": "Additional Spaces",     "status": "ok",      "additional_space_checks": [ …per-space verdicts… ] },
      { "id": "resources",       "label": "Resource Availability", "status": "warning","resource_checks": [ {name, requested, booked, total, available, status} ] }
      // … opening_hours, recurring (when applicable)
    ],
    "overall_status": "error",
    "suggested_slots": [ { "starts_at": "…", "ends_at": "…" } ],
    "ai_assessment": { "ai_available": false, "recommendation": "reject", "summary": "…", "key_points": [ … ] },
    "audit_log": [ … ],
    "can_approve": false,
    "can_override": true,
    "is_additional_only_manager": false
  }
}
```

For an ops manager covering only additional spaces, the same endpoint returns `is_additional_only_manager: true` with `my_space_requests` and checks scoped to their spaces.

---

## Spaces & Layouts

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/spaces` | — (public) | All active spaces with layouts, capacities, images |
| `GET` | `/spaces/:id` | token | One space |
| `POST` | `/spaces` | admin | Create a space |
| `PATCH` | `/spaces/:id` | admin | Update a space |
| `POST` | `/spaces/:id/layouts` | admin | Add a layout |
| `PATCH` | `/spaces/:id/layouts/:layoutId` | admin | Update a layout |
| `DELETE` | `/spaces/:id/layouts/:layoutId` | admin | Delete a layout |

## Resources

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/resources` | — (public) | List staff and equipment with quantities |
| `GET` | `/resources/:id` | token | One resource |
| `GET` | `/resources/:id/availability` | token | Availability in a window — query `starts_at`, `ends_at`, optional `exclude_event_id`; returns `total_quantity`, `booked_quantity`, `available_quantity` |
| `POST` | `/resources` | admin | Create |
| `PATCH` | `/resources/:id` | admin | Update |

## Allocations (area assignments)

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/allocations` | admin | All manager↔space assignments |
| `GET` | `/allocations/workload` | admin | Per-manager areas, pending reviews, upcoming events, recent actions |
| `GET` | `/allocations/my-areas` | ops | The caller's assigned areas with live pending/upcoming counts |
| `POST` | `/allocations` | admin | Assign a manager to a space — body `{ manager_id, space_id }` |
| `DELETE` | `/allocations/:id` | admin | Remove an assignment |
| `GET` | `/allocations/area/:spaceId` | ops/admin | Area overview — space detail, pending requests, upcoming events, 30-day utilisation |

One manager may cover several spaces and one space may have several managers.

## Dashboard & Calendar

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/dashboard` | ops/admin | Pending approvals, upcoming events, space utilisation %, resource load per day — scoped to the caller's assigned areas for ops managers |
| `GET` | `/dashboard/organiser` | organiser | Status counts, recent events, recent reviewer feedback |
| `GET` | `/calendar` | token | Events overlapping a window — query `view=day\|week\|month` (required), `date=YYYY-MM-DD` (required), optional `space_id`, `resource_id` |

## Public

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/public/events` | — | Approved, published, not-yet-ended events with poster, summary, announcement, space, layout, capacity. Never exposes drafts, internal notes or organiser identities |

## Users (admin)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/users` | List users with assigned areas; optional `?role=operations_manager` filter |
| `POST` | `/users` | Create an organiser or operations-manager account (admin role cannot be self-provisioned) |
| `PATCH` | `/users/:id` | Update name, role, timezone or active flag |

## Notifications

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/notifications` | Latest 50 with `unread_count` |
| `PATCH` | `/notifications/:id/read` | Mark one read |
| `PATCH` | `/notifications/read-all` | Mark all read — body `{ "all": true }` |

## AI (always fallback-safe)

| Method | Path | Body | Response |
|---|---|---|---|
| `POST` | `/ai/suggest-slots` | `{ space_id, starts_at, ends_at, setup_minutes?, teardown_minutes? }` | `{ message, slots: [ {starts_at, ends_at} ] }` — slots computed from real availability, never invented |
| `POST` | `/ai/estimate-resources` | `{ event_type, expected_attendance, starts_at?, ends_at? }` | `{ ai_available, estimates: [ {name, type, suggested_quantity} ] }` — rule-based when no key |
| `POST` | `/ai/generate-announcement/:id` | `{}` (event must be approved) | `{ ai_available, summary, announcement }` — saved as drafts; publishing is a separate human action |

## Health

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Liveness + database connectivity — `{ "success": true, "data": { "status": "ok", "database": "connected" } }` |
