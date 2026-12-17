# Eventify — Event Management & Ticket Booking

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](#)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](#)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)](#)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-336791?logo=postgresql&logoColor=white)](#)
[![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-2-FF5C00)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](#license)

Eventify is a full-stack event discovery, management, and ticket-booking platform for attendees, organizers, and administrators. Attendees browse and book events with QR tickets, organizers create events and scan tickets at the door, and admins moderate the whole platform.

> **Honesty note:** the seeded events in development databases are clearly labeled demo content (`[Demo event]` descriptions, `demo-` slugs), and payments are **simulated** — no real money is charged anywhere in this system.

**Live demo:** _Coming soon — deployment in preparation (see [Deployment](#deployment))._

**Steps 1–4 review (17 Dec 2026):** See the [final verification record](docs/WEBSITE_AUDIT.md#final-verification--17-december-2026), [email checks](docs/EMAIL_SETUP.md), [physical QR results](docs/QR_SCANNER_TESTING.md) and [UI/accessibility matrix](docs/UI_ACCESSIBILITY_AUDIT.md). Verification used isolated databases and a local production build. Public HTTPS configuration and hosted behavior are separate release checks.

---

## Key features

**Attendees**
- Discover published events with search, category, city, date, price filters and sorting
- Event detail pages with real ticket-type selection, quantity stepper, and server-confirmed pricing
- Free instant registration; paid booking via a **simulated** demo checkout (no card data collected)
- Booking confirmation page with per-ticket QR downloads (PNG/SVG)
- Dashboard: Overview, My Registrations, My Bookings, My Tickets (with QR download), Payment History, Saved Events (favorites synced to the account), Notifications
- Booking cancellation with seat release before any ticket is checked in; profile editing and secure password change

**Organizers**
- Create/edit/publish/cancel events; manage ticket types (price, quantity, activation)
- Per-event registrations and attendee lists; organizer-scoped confirmed demo revenue and registration charts
- **QR check-in**: camera scanning (`html5-qrcode`), QR image upload or pasted token with explicit admission confirmation; separate manual ticket-ID action. Both methods enforce ownership, the check-in window and duplicate rejection.

**Admins**
- Platform dashboard, searchable/paginated user management (roles, activation; last-admin and self-protection guards)
- Event moderation (publish/cancel/feature/delete), category and venue management
- Globally paginated **demo payment records** API/UI (search, status/event/date filters, confirmed-revenue totals)
- Ticket management, attendance reports with CSV export, analytics

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, React Router DOM 7, Axios, Lucide icons, Recharts, html5-qrcode |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, Psycopg 3 |
| Database | Neon PostgreSQL (serverless) |
| Auth | JWT access/refresh tokens, Argon2id password hashing (`pwdlib`), role-based guards |
| Tooling | ESLint, Oxlint, Ruff, Pytest, Git |

## System architecture

```mermaid
flowchart LR
    subgraph Client["Browser (React + Vite)"]
        UI["Attendee / Organizer / Admin portals"]
        CAM["Camera QR scanner (html5-qrcode)"]
    end
    subgraph API["FastAPI backend :8000"]
        AUTH["Auth (JWT + rate limiting)"]
        EV["Events, categories, venues"]
        REG["Registrations + demo payments"]
        TIX["Tickets + signed QR tokens"]
        ATT["Attendance / check-in"]
        ADM["Admin: users, payments, reports"]
    end
    DB[("Neon PostgreSQL")]
    UI -->|REST /api/v1| AUTH & EV & REG & TIX & ADM
    CAM --> ATT
    AUTH & EV & REG & TIX & ATT & ADM --> DB
```

## Database architecture

Alembic migrations (current head `f1a2b3c4d5e6`):

| Revision | Purpose |
|---|---|
| `3ae253bd2654` | Initial `users` table |
| `b7c8d9e0f1a2` | Categories, venues, events, ticket types, registrations, tickets, waitlist |
| `c9d0e1f2a3b4` | QR attendance audit (`ticket_checkins`) |
| `d1e2f3a4b5c6` | Planned platform tables (organizers, bookings, payments, favorites, notifications, …) |
| `f1a2b3c4d5e6` | Email verification fields on `users` |

Design notes:
- Integer primary keys throughout (no UUIDs); foreign keys with explicit `ondelete` behavior; check constraints for capacity, prices, and status values.
- **Registration-based ticketing is the live booking system of record.** The `bookings`/`booking_items`/`payments` tables exist from the planned-schema migration but are intentionally unused — demo payments are pending→confirmed registration transitions, not a second ledger.
- Demo payment integrity: registration reserves seats atomically (`FOR UPDATE` + conditional update), price computed server-side, duplicate active registrations rejected, idempotent payment retries, failed/cancelled demo payments release inventory and issue **no** tickets.

## Workflows

**Booking:** select ticket type & quantity → checkout (simulated payment notice, no card fields) → server creates registration (free = confirmed instantly; paid = pending with 15-minute reservation) → demo payment `success` confirms and issues one unique ticket per admission, `failed`/`cancelled` cancels and releases seats → confirmation page with QR downloads.

**QR tickets:** each ticket gets an HMAC-SHA256-signed token containing version, ticket and event IDs, booking reference and issue time. Organizers verify (`/events/{id}/tickets/verify`, read-only) then check in (`/events/{id}/check-in`, row-locked, unique audit row). Cancelling an unused booking voids its tickets. Once any ticket is used, the booking cannot release those seats.

## Getting started (Linux)

Prerequisites: Python 3.12+, Node.js `^20.19.0 || >=22.12.0` (required by Vite 8), access to a PostgreSQL database (Neon recommended).

```bash
git clone <your-fork-url> && cd Eventify
python3 -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements.txt
cd frontend && npm install && cd ..
```

### Environment

Backend — copy `backend/.env.example` to `backend/.env` and fill in (never commit the real file):

```env
DATABASE_URL=postgresql://user:password@host.neon.tech/dbname?sslmode=require
EVENTIFY_JWT_SECRET=<generate-a-long-random-secret-at-least-32-chars>
FRONTEND_URL=http://localhost:5173
EVENTIFY_QR_SECRET=<optional-separate-qr-signing-secret>
EMAIL_PROVIDER=none            # set to smtp + SMTP_* to enable real email (see Email setup)
```

Frontend — copy `frontend/.env.example` to `frontend/.env.local`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

### Database migration & seed

```bash
cd backend
python -m alembic upgrade head     # apply migrations (review first!)
python -m alembic current          # confirm revision = f1a2b3c4d5e6 (head)
python scripts/seed_demo_data.py            # dry-run (no writes)
python scripts/seed_demo_data.py --execute   # local development DB only
```

The seed is idempotent (safe to re-run) and creates 10 categories, 8 venues, 2 demo organizer accounts, 26 clearly-labeled demo events, and 36 ticket types. It refuses to write to a remote database unless `SEED_ALLOW_REMOTE=1` is set — demo organizer passwords are development-only; set `SEED_ORGANIZER_PASSWORD` or delete demo accounts before any public deployment.

### Run locally

```bash
# Backend (terminal 1)
cd backend && python -m uvicorn main:app --reload --port 8000
# Frontend (terminal 2)
cd frontend && npm run dev
```

Frontend: <http://localhost:5173> · API docs (Swagger): <http://127.0.0.1:8000/docs>

### Testing & linting

```bash
(cd backend && python -m ruff check . && python -m ruff format --check . && python -m pytest)
(cd frontend && npm run lint && npm run lint:ox && npm run build && npm audit)
```

Backend tests use isolated SQLite and a temporary Unix-socket PostgreSQL cluster for concurrency checks (PostgreSQL 18 binaries required). Pytest overrides the database and mail settings before importing the application. SMTP is disabled or mocked. See [email browser tests](docs/EMAIL_SETUP.md#isolated-browser-test) for Playwright setup.

#### Complete reusable browser harness

`scripts/e2e_harness.py` boots its own disposable Unix-socket PostgreSQL cluster,
applies and checks Alembic migrations, seeds a template database through the real
application services, builds the frontend, then runs each suite against an
**independent clone** of that template so no suite can contaminate another. It
never reads the configured `DATABASE_URL` and never sends real email.

```bash
# Every browser suite (the full release gate):
python3 scripts/e2e_harness.py --all

# Explicit suite list (equivalent to --all today):
python3 scripts/e2e_harness.py \
  --suite browser-smoke --suite authenticated --suite email \
  --suite responsive --suite scanner --suite interactions \
  --suite ui-light --suite ui-dark --suite affected --suite axe \
  --suite workflows --suite performance
```

Available suites: `browser-smoke`, `authenticated`, `email`, `responsive`,
`scanner`, `interactions`, `ui-light`, `ui-dark`, `affected`, `axe`, `workflows`,
`performance`. Set `E2E_CHROMIUM_PATH` if Chromium is not on `PATH`. Private logs
and screenshots are printed at the start of each run and kept under
`/tmp/eventify-results-*`; no real credentials, tokens or emails are stored there.

## Security features

- Argon2id password hashing (legacy hashes still verify); JWT access (30 min) / refresh (7 d) tokens with type separation and `jti`
- Role-based authorization (attendee/organizer/admin) enforced server-side; deactivated accounts are rejected on every request
- Admin self-protection + last-active-admin guard on user management
- Rate limiting on auth endpoints and QR verify/check-in; CORS restricted to configured origins (credentials-aware, no wildcard)
- HMAC-signed QR tokens with a signing key derived separately from the JWT secret; signed-token tampering rejected
- Generic error responses (no stack traces/secrets to clients); secrets only via environment variables

### Email setup (password reset, verification, booking emails)

**Step 2: PASS.** Gmail SMTP authentication, verified STARTTLS and message acceptance passed. The user confirmed that the approved test arrived in their Gmail inbox with the correct purple-and-white Eventify branding. See the [verification record](docs/WEBSITE_AUDIT.md#email-configuration-verification).

`EMAIL_PROVIDER=none` (default) disables delivery. For SMTP, see [Email setup](docs/EMAIL_SETUP.md) and [`backend/.env.example`](backend/.env.example). Gmail requires 2-Step Verification and a Google **App Password**. Use verified STARTTLS on 587 or implicit TLS on 465. Set the public HTTPS frontend origin in `FRONTEND_BASE_URL` or `FRONTEND_URL` before sending links to other devices.

From `backend/`, with the virtual environment active:

```bash
python scripts/test_email.py --check    # configuration only
python scripts/test_email.py --connect  # DNS, TLS, authentication; no email
```

Registration queues separate welcome and verification messages. Verification is optional; resend from **My Profile**. Verification links expire after 24 hours. Password-reset links expire after 15 minutes and can be redeemed once. Password changes invalidate older reset and refresh tokens. Both types of link carry the token in a URL fragment. The verification columns are part of migration `f1a2b3c4d5e6`.

Booking confirmations, booking cancellations and event cancellations are queued after commit. A queue submission or SMTP acceptance does not prove inbox delivery. In-app notifications remain the durable record.

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the production-safe checklist, env vars, Render/Vercel setup, migration/rollback flow, and smoke tests. See also [docs/SECURITY.md](docs/SECURITY.md) and [docs/DATABASE_BACKUP.md](docs/DATABASE_BACKUP.md).

- **Frontend (Vercel):** root `frontend`, build `npm run build`, output `dist`, set `VITE_API_BASE_URL=https://<backend>/api/v1`. `frontend/vercel.json` provides SPA rewrites.
- **Backend (Render/Railway/Fly/VM):** install `backend/requirements.txt`, set env vars (`DEBUG=false`, HTTPS `FRONTEND_URL`/`FRONTEND_BASE_URL`, Neon `DATABASE_URL`), run `python -m alembic upgrade head` as a release step after backup, start `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- **Health checks:** `GET /api/v1/health` (liveness), `GET /api/v1/health/ready` (DB readiness).

## Screenshots

Screenshots captured during authenticated browser testing live in [`docs/screenshots/`](docs/screenshots/): homepage (desktop + mobile), explore, event details, checkout, booking confirmation, and the attendee/organizer/admin dashboards. (Test data only — no real credentials or usable QR tokens are shown.)

## Final verification (17 December 2026, isolated local run)

- Python 3.12.16: backend compile PASS, **187 passed**, 0 failed, 0 skipped, 1 warning (TestClient deprecation). Ruff lint + format clean repo-wide; ESLint, Oxlint and production build PASS; pip/npm audits clean.
- Browser harness `--all`: smoke 8/8, authenticated 87/87, mocked email 32/32, responsive 18/18, scanner 6/6, interactions 28 scans/0 failures, light 258/0, dark 258/0, affected 62/0, axe 9/0, security workflows 13/13.
- Runtime (loopback): API medians 3–21 ms (p95 ≤ 61 ms); dashboard UI loads ~0.92–0.94 s median; zero duplicate API requests on tracked flows.
- Rate-limit/XFF security: 24 unit regressions plus real-browser cross-origin, CORS, header, XSS and IDOR checks passed.
- No Neon access, real email, payment, secret rotation or deploy in the verification pass. The Step 5 work was committed and pushed as `410e1fd` by another process; GitHub Actions CI run `50064775212` completed **success** on that exact SHA (backend + frontend). Historical physical-QR and real-Gmail evidence is preserved in `docs/WEBSITE_AUDIT.md`.

## Known limitations

- Payments are **simulated demo payments** only; no payment gateway is integrated and no real charges occur.
- Seeded events are labeled demo content with fixed 2027 dates for development.
- Both physical laptop and phone QR scans passed, including duplicate rejection. Camera access requires HTTPS or loopback. [Scanner evidence and USB cleanup status](docs/QR_SCANNER_TESTING.md).
- The browser checks use Chromium. Screen-reader behavior, touch ergonomics and other browser engines still need manual review.
- Organizer event cover images are URL-based (validated `http(s)://` or root-relative `/…` paths served from `frontend/public/images/`); persistent object storage uploads are not implemented — do not rely on ephemeral host filesystems for uploads.
- The `bookings`/`payments` tables are schema-only (planned platform tables); the registration flow above is the live system.
- Notifications are created by domain flows only; there is no admin broadcast composer yet.
- Email delivery is best-effort: the bounded in-process queue can drop work at capacity or shutdown. Forgot-password responses stay generic. An authenticated resend reports when mail cannot be queued.

## License

MIT
