# VenueSync — Intelligent Venue & Event Resource Scheduling Platform

> **Every Space. Every Resource. In Sync.**

**Live application:** https://warm-cendol-362238.netlify.app
**Live API:** https://venuesync-api.onrender.com/api/health

---

## 🎥 Demo Video

> **[PASTE YOUR VIDEO LINK HERE]** *(unlisted YouTube / Google Drive)*

---

## VenueSync at a Glance

- [VenueSync Platform Overview](docs/images/venuesync-overview.png)
- [Multi-Space Booking & Approval Workflow](docs/images/multi-space-approval-workflow.png)
- [Intelligent Scheduling & Conflict Detection](docs/images/intelligent-scheduling-conflict-detection.png)

## System Design & Architecture

- [System Architecture](docs/architecture.md)
- [Class Diagram](docs/class-diagram.md)
- [Database ER Diagram](docs/database-erd.md)
- [Event Approval Workflow](docs/event-workflow.md)
- [Booking Conflict Detection](docs/booking-engine.md)
- [AI Design Notes — Prompts, Model Choice and Accuracy](docs/ai-notes.md)

---

## 1. The Problem

An indoor arena (Nectar Arena) hosts concerts, championships, exhibitions, conferences and hospitality functions across a handful of spaces with limited staff teams and equipment. Multiple organisers request the same spaces and resources at overlapping times. Without coordination this produces double bookings, missed setup/teardown windows, staff shortages and attendance that exceeds a layout's safe capacity.

VenueSync takes every event **from request to approval to the public listing** while guaranteeing, server-side, that:

- a space can never be double-booked — including setup and teardown buffers;
- pooled resources (security, medical, screens, sound…) are never over-committed in an overlapping window;
- attendance cannot exceed the chosen layout's capacity;
- recurring events are validated occurrence by occurrence;
- events crossing midnight and the venue's timezone (Asia/Dubai, UTC+4) behave correctly;
- cancelling an event immediately releases its space and resources.

## 2. Features

**Venue set-up** — six spaces (Main Arena, Exhibition Hall, two hospitality suites, two parking zones) with opening hours; fourteen layouts with their own capacities (Concert 18,000; Basketball 12,000; …); per-layout and per-space imagery.

**Resources** — staff teams (security, cleaning, medical, stewards, technical crew) and equipment (LED screens, sound systems, barriers, staging, lighting), each with total quantity and live availability in any time window.

**Event requests & approval workflow** — draft → submitted → approved / rejected / changes-requested → completed / cancelled. Only approved events reserve space and resources. Every decision is recorded in a per-event audit log.

**Multi-space requests** — an organiser may request a primary space plus additional spaces (e.g. Main Arena + Parking Zone North with a required number of parking bays). Each additional space's ops manager approves **their own** space first; the primary-space manager can give final event approval only once every space request is cleared, and rejections by additional managers are surfaced to the primary manager who decides what feedback reaches the organiser.

**Scheduling intelligence** — clash detection with setup/teardown buffers, resource availability arithmetic, recurring-occurrence validation, and deterministic free-slot suggestion.

**Calendar** — day, week and month views with space filtering; organisers see all events with their own highlighted distinctly.

**Public listing** — a no-login homepage showing happening-now and upcoming approved, published events with posters, venue showcase and resources overview.

**Dashboards** — ops/admin command centre (pending approvals, upcoming events, space utilisation %, per-day resource load; area-scoped for ops managers) and an organiser dashboard (status counts, reviewer feedback, quick actions).

**AI assistance** — slot suggestions when a request clashes, resource estimation from event type and attendance, announcement drafting for the public page, and a decision assessment in the ops review brief. AI only suggests; humans approve every booking and every published text. All features degrade to rule-based fallbacks when no API key is present.

**Role-based access** — enforced in middleware on every protected route, never merely by hiding UI.

## 3. Tech Stack and Why

| Layer | Technology | Why chosen |
|---|---|---|
| Frontend | HTML5, CSS3, vanilla JS, Fetch API | Zero build tooling; the scheduling logic lives server-side, so the client stays a thin, inspectable layer — appropriate for a scheduling product whose correctness must be provable |
| Backend | Node.js + Express 5 (CommonJS) | Small, explicit routing/middleware pipeline; transactions and per-route role gates map naturally onto REST endpoints |
| Database | PostgreSQL 18 on Neon | Real relational integrity for the constraint-heavy domain: enums, foreign keys, `CHECK`s, partial indexes; Neon gives a managed free-tier Postgres |
| Driver | `node-postgres` (pg) with raw SQL | Full visibility of the SQL that enforces business rules (overlap windows, quantity sums); no ORM to obscure constraint behaviour |
| Auth | JWT (15-min access + rotating 7-day refresh), bcryptjs, Passport, Google OAuth | Standard, stateless, role-carrying tokens with short-lived access and revocable refresh |
| AI | OpenAI GPT-4o-mini (`openai` SDK) with rule-based fallbacks | Cheapest adequate model for short structured tasks; fallbacks guarantee reviewers can run everything keyless |
| Uploads | Multer | Minimal multipart handling for event posters |
| Testing | Jest | One-command unit tests of the scheduling engine and API envelope with a mocked pg pool |

## 4. Architecture

See [System Architecture](docs/architecture.md) and the [architecture diagram](docs/images/architecture-diagram.png). In brief: a static client served from `client/` calls a REST API; every protected route chains `authenticate → authorise(roles) → authoriseArea → controller`; controllers transact against PostgreSQL; `utils/clashDetection.js` is the single source of truth for availability used by both the slot-check endpoint and the approval path.

## 5. Database

See [Database ER Diagram](docs/database-erd.md). Thirteen tables (`users`, `refresh_tokens`, `spaces`, `layouts`, `resources`, `events`, `event_resources`, `event_space_requests`, `event_audit_log`, `manager_area_assignments`, `notifications`, `event_pricing`, plus migration/seed trackers) with four enums and integrity enforced in-schema — including `CHECK (ends_at > starts_at)` and the partial index on approved events that powers clash detection.

## 6. Setup on a Clean Machine

Prerequisites: Node.js 20+, a PostgreSQL database (Neon free tier works).

```bash
# 1. Configure the server environment
cd server
cp .env.example .env        # then fill DATABASE_URL / DATABASE_URL_UNPOOLED / JWT_SECRET

# 2. Install, migrate and seed (idempotent — safe to re-run)
npm install
npm run migrate
npm run seed

# 3. Run tests (single command; no DB needed — pg pool is mocked)
npm test

# 4. Start the API                                   (terminal 1)
npm run dev                                            # http://localhost:5000

# 5. Serve the frontend                               (terminal 2)
cd ..
node serve-client.js                                   # http://localhost:5500
```

Open http://localhost:5500 — `client/index.html` routes to the public homepage, so the same folder deploys as-is to Netlify.

## 7. Environment Variables

Every variable is listed in [`server/.env.example`](server/.env.example):

| Variable | Purpose |
|---|---|
| `PORT` | API listen port (Render injects its own) |
| `NODE_ENV` | `development` / `production` / `test` |
| `DATABASE_URL` | Neon **pooled** URL used by the running app |
| `DATABASE_URL_UNPOOLED` | Neon direct URL used by migrations/seeds |
| `JWT_SECRET` | Signing secret (long random string in production) |
| `JWT_EXPIRES_IN` | Access-token lifetime (`15m`) |
| `OPENAI_API_KEY` | Optional — rule-based fallbacks run when empty |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` | Optional Google sign-in |
| `FRONTEND_URL` | OAuth redirect target |
| `CORS_ORIGIN` | Comma-separated allowed browser origins |

No secret is committed; `.env` files are git-ignored and a repo-wide scan confirms no credentials in source.

## 8. Demo Login for Each Role

| Role | Email | Password | Lands on |
|---|---|---|---|
| Admin | `admin@venuesync.com` | `Admin@1234` | Admin command centre |
| Operations Manager | `ops@venuesync.com` | `Ops@1234` | Operations dashboard (assigned areas only) |
| Event Organiser | `organiser@venuesync.com` | `Organiser@1234` | Organiser dashboard |
| Public Visitor | — no login — | — | Homepage and public events |

Seeded demo data: five events spanning every status (approved + published, submitted, changes-requested, draft, completed) with resources attached and a complete audit trail; the ops manager is allocated Main Arena and Exhibition Hall.

## 9. API Documentation

All responses share the envelope `{ "success": true, "data": … }` or `{ "success": false, "message": …, "details": … }` with correct status codes (200/201/400/401/403/404/409/500).

**Auth** — `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/refresh` · `POST /api/auth/logout` · `GET /api/auth/me` · `GET /api/auth/google` (+ `/callback`)

**Events** — `GET /api/events` (role-scoped) · `POST /api/events` (organiser) · `GET/PATCH /api/events/:id` · `POST /api/events/:id/submit` · `POST /api/events/:id/review` (`approve|reject|request_changes`, `override`) · `POST /api/events/:id/cancel` · `POST /api/events/:id/complete` · `POST /api/events/:id/publish` · `POST /api/events/:id/poster` (multipart) · `GET /api/events/:id/audit` · `GET /api/events/:id/decision-brief`

**Spaces** — `GET /api/spaces` (public) · `GET /api/spaces/:id` · admin writes incl. nested `/layouts` routes
**Resources** — `GET /api/resources` (public) · `GET /api/resources/:id/availability` · admin writes
**Allocations** — `GET /api/allocations` · `/workload` · `/my-areas` · `POST /api/allocations` · `DELETE /api/allocations/:id` · `GET /api/allocations/area/:spaceId`
**Dashboards & calendar** — `GET /api/dashboard` · `GET /api/dashboard/organiser` · `GET /api/calendar?view=day|week|month&date=YYYY-MM-DD`
**Public** — `GET /api/public/events` (no auth; approved + published only)
**Users (admin)** — `GET/POST /api/users` · `PATCH /api/users/:id`
**Notifications** — `GET /api/notifications` · `PATCH /api/notifications/:id/read` · `PATCH /api/notifications/read-all`
**AI** — `POST /api/ai/suggest-slots` · `POST /api/ai/estimate-resources` · `POST /api/ai/generate-announcement/:id`
**Health** — `GET /api/health`

## 10. Testing

```bash
cd server && npm test
```

22 Jest tests cover the scheduling engine and response contract with the pg pool mocked: buffered space-clash detection, resource availability thresholds (ok/warning/error and `available = total − booked`), blocking-filter behaviour, free-slot bounds, and the API envelope (status codes, details, no stack-trace leakage).

## 11. Deployment

The application is live on free tiers only:

| Component | Host | URL |
|---|---|---|
| Frontend | Netlify | https://warm-cendol-362238.netlify.app |
| API | Render | https://venuesync-api.onrender.com/api |
| Database | Neon PostgreSQL | serverless free tier |

Render is configured with root directory `server`, build `npm install`, start `npm start`, and the environment variables of §7 (plus `NODE_ENV=production`, `CORS_ORIGIN` and `FRONTEND_URL` pointed at the Netlify origin). Migrations and seeds were applied through the Render shell. Netlify serves `client/` directly; `client/index.html` routes `/` to the homepage and `_redirects` keeps deep links and refreshes working.

## 12. Assumptions

- Only **approved** events reserve space/resources; drafts and submitted requests hold nothing — clashes surface at approval time by design.
- A single venue operates the platform; the venue timezone is fixed to Asia/Dubai (UTC+4) while all instants are stored as TIMESTAMPTZ.
- Self-registration always creates an organiser; privileged roles are provisioned by an admin.
- An ops manager may exceptionally approve a conflicting booking with an explicit, audited override — this models real arena practice while keeping every override traceable.
- Recurrence expansion approximates months as 30 days for clash iteration.

## 13. Known Limitations

- Poster uploads are written to the Render filesystem, which is ephemeral — replacing Multer disk storage with S3/Cloudinary would persist them across deploys.
- Render's free tier sleeps after idle periods, so the first request after a cold start can take ~30 seconds.
- Approval serialises clash checks in transactions rather than using exclusion constraints (`tstzrange` + `btree_gist`), which was a deliberate simplicity trade-off; the audit trail compensates operationally.
- Opening-hours checks are informational in the brief rather than hard-blocking.
- Google sign-in requires credentials configured on both Render and Google Cloud Console; email/password works regardless.
