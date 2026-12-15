# VenueSync — Intelligent Venue & Event Resource Scheduling Platform

> **Every Space. Every Resource. In Sync.**

An arena operations and event scheduling platform for **Nectar Arena**. Manages the full lifecycle of every event from an organiser's initial request through multi-manager approval to the public listing — while enforcing strict scheduling rules: no double-booking of spaces or resources, including setup and teardown buffers.

---

## Quick Start

```bash
# Terminal 1 — Backend API (port 5000)
cd nectar/server
npm run dev

# Terminal 2 — Frontend (port 5500)
cd nectar
node serve-client.js
```

Open: **http://localhost:5500**

---

## Demo Credentials

| Role | Email | Password |
|---|---|---|
| Admin | admin@venuesync.com | Admin@1234 |
| Ops Manager | ops@venuesync.com | Ops@1234 |
| Organiser | organiser@venuesync.com | Organiser@1234 |
| Public Visitor | — no login — | browse homepage |

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript, Fetch API |
| Backend | Node.js 20+, Express.js 5 |
| Database | PostgreSQL 18 (Neon serverless) |
| Authentication | JWT (15min access + 7-day refresh rotation), bcryptjs, Passport.js, Google OAuth |
| AI | OpenAI GPT-4o-mini with rule-based fallbacks (no paid key needed to run) |
| File uploads | Multer — event posters saved to `client/assets/posters/` |

---

## User Roles

| Role | Key Permissions |
|---|---|
| **Admin** | Full access; manage users, spaces, layouts, resources, allocations |
| **Operations Manager** | Review/approve events **in assigned areas only**; area-scoped dashboard |
| **Organiser** | Create event requests; request multiple spaces; submit; upload poster; own events only |
| **Public Visitor** | View approved+published events on homepage (no login) |

---

## Project Structure

```
nectar/
├── serve-client.js          ← Zero-redirect static server for frontend
├── client/
│   ├── css/style.css        ← Dual-theme design system (command + elegant)
│   ├── js/app.js            ← Shared: Auth, apiFetch, renderSidebar/Topbar
│   ├── assets/              ← Space/layout images + uploaded event posters
│   └── pages/
│       ├── home.html        ← Public landing page
│       ├── login.html       ← Sign in (email/password + Google)
│       ├── register.html    ← Organiser self-registration
│       ├── public.html      ← Public approved-event listing
│       ├── dashboard.html   ← Admin / Ops Manager command centre
│       ├── organiser-dashboard.html
│       ├── events.html      ← Event list (role-scoped)
│       ├── new-event.html   ← Multi-space event request form
│       ├── edit-event.html  ← Edit draft events
│       ├── event-detail.html ← Detail + Decision Brief + actions
│       ├── calendar.html    ← Month/week/day calendar
│       ├── spaces.html      ← Space + layout management
│       ├── resources.html   ← Resource management
│       ├── allocations.html ← Area allocation management
│       └── users.html       ← User management
└── server/
    ├── src/
    │   ├── server.js        ← HTTP entry point
    │   ├── app.js           ← Express app: middleware + routes
    │   ├── config/          ← database.js, passport.js
    │   ├── middleware/       ← auth.js, errorHandler.js, upload.js
    │   ├── routes/          ← auth, events, spaces, resources, allocations, notifications, ai, misc
    │   ├── controllers/     ← one per domain area
    │   ├── services/        ← aiService.js, tokenService.js
    │   └── utils/           ← clashDetection.js, response.js
    └── database/
        ├── migrations/      ← 001_schema → 005_fix_constraints
        └── seeds/           ← 001_seed → 003_clean_demo
```

---

## Database Tables

| Table | Purpose |
|---|---|
| `users` | All user accounts with role enum |
| `refresh_tokens` | JWT refresh token rotation |
| `spaces` | Arena spaces with opening hours and images |
| `layouts` | Space configurations with capacity and images |
| `resources` | Staff teams and equipment with quantities |
| `events` | Full event record including AI fields and poster |
| `event_resources` | Resources requested per event |
| `event_space_requests` | Per-space approval tracking for multi-space events |
| `event_audit_log` | Complete action history |
| `manager_area_assignments` | Which ops managers cover which spaces |
| `notifications` | In-app notification store |
| `event_pricing` | Optional financial estimates per event |

**Enums:** `user_role`, `event_status`, `resource_type`, `recurrence_type`

---

## Event Lifecycle

```
DRAFT → SUBMITTED → APPROVED → COMPLETED
                 → REJECTED
                 → CHANGES_REQUESTED → SUBMITTED (resubmit)
APPROVED → CANCELLED
```

**Multi-space approval rule:** When an event requests additional spaces, each additional space's ops manager must approve their space first. Only then can the primary space's ops manager give final event approval. Rejections by additional managers stay in `event_space_requests` without changing `events.status` — the primary manager sees all rejections and decides what feedback to send the organiser.

---

## AI Features

All AI features have rule-based fallbacks — the app runs fully without an OpenAI API key.

| Feature | How it works |
|---|---|
| **Slot Check** | Queries DB for approved bookings, finds next 3 conflict-free slots (AI only words the message) |
| **Resource Estimation** | Estimates staff/equipment from event type + attendance (AI or rules) |
| **Announcement Generation** | Drafts public text; human must approve before publishing |
| **Decision Assessment** | Rule-based recommendation in ops review brief (approve/review_carefully/reject) |

---

## Running Migrations and Seeds

```bash
cd nectar/server

# Run all pending migrations
npm run migrate

# Run all pending seeds
npm run seed
```

---

## Environment Variables

```env
# server/.env
PORT=5000
NODE_ENV=development
DATABASE_URL=            # Neon pooled (runtime)
DATABASE_URL_UNPOOLED=   # Neon direct (migrations)
JWT_SECRET=              # Change in production
JWT_EXPIRES_IN=15m
OPENAI_API_KEY=          # Optional
GOOGLE_CLIENT_ID=        # Optional
GOOGLE_CLIENT_SECRET=    # Optional
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
FRONTEND_URL=http://localhost:5500
CORS_ORIGIN=http://localhost:3000,http://localhost:5500,http://127.0.0.1:5500
```

---

## Clash Detection

**Space clash:** Uses PostgreSQL `OVERLAPS` on buffered time windows.
```
Proposed window = [starts_at − setup_minutes, ends_at + teardown_minutes]
Existing window = [event.starts_at − event.setup, event.ends_at + event.teardown]
Clash if windows overlap AND space matches AND existing event is 'approved'
```

**Resource clash:** For each requested resource, sums quantity already committed in overlapping approved events. Blocks if requested > available.

**Free slot suggestions:** Walks forward from requested time, testing each candidate slot, jumping past clashing events until 3 free slots are found (max 90-day search window).

---

## Deployment

### Backend → Render (free tier)

1. Push the repo to GitHub
2. New Web Service on Render → connect repo → **Root Directory:** `server`
3. **Build Command:** `npm install`
4. **Start Command:** `npm start`
5. Add environment variables in Render dashboard (copy from `.env.example`):
   - `DATABASE_URL` — pooled Neon URL
   - `DATABASE_URL_UNPOOLED` — direct Neon URL
   - `JWT_SECRET` — random 32+ char string
   - `JWT_EXPIRES_IN` — `15m`
   - `NODE_ENV` — `production`
   - `CORS_ORIGIN` — your Cloudflare Pages URL (e.g. `https://venuesync.pages.dev`)
   - `FRONTEND_URL` — same Cloudflare Pages URL
   - `OPENAI_API_KEY` — optional
6. After first deploy, run migrations via Render Shell:
   ```
   npm run migrate
   npm run seed
   ```

### Frontend → Cloudflare Pages (free tier)

1. New Pages project → connect repo → **Root Directory:** `client`
2. **Build Command:** *(leave blank — static files)*
3. **Build Output Directory:** `/`
4. Update `client/js/app.js` line 1: change `const API = 'http://localhost:5000/api'` to your Render URL:
   ```js
   const API = 'https://your-app.onrender.com/api';
   ```
5. Commit and push — Cloudflare deploys automatically

### Known limitations for deployment
- **Event poster uploads** are stored on Render's ephemeral filesystem — they will be lost on redeploy. For production, replace Multer disk storage with S3 or Cloudinary.
- Render free tier spins down after 15 minutes of inactivity — first request after sleep takes ~30 seconds.

| Component | Target | Free tier |
|---|---|---|
| Frontend | Cloudflare Pages | ✅ |
| Backend | Render | ✅ (with cold starts) |
| Database | Neon PostgreSQL | ✅ |
