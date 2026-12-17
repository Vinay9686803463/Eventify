# Eventify — Vercel Deployment Guide (Frontend + Backend)

This guide prepares Eventify for a **Vercel frontend + Vercel backend + existing Neon PostgreSQL** deployment. It is documentation/preparation only — no deployment was performed and no production data was changed.

## Architecture

| Component | Target | Notes |
|---|---|---|
| Frontend | Vercel Project A (static Vite/React) | Root directory: `frontend` |
| Backend | Vercel Project B (Python FastAPI serverless) | Root directory: `backend` |
| Database | Existing Neon PostgreSQL | Keep existing data; do not reset/seed. Use Neon pooled connection string for serverless. |
| Email | Gmail SMTP (existing) or Resend HTTPS (serverless-compatible) | Vercel serverless blocks outbound SMTP ports 25/465/587; use `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` for Vercel. SMTP remains supported for local/VM hosts. |

## Repository files used for Vercel

- `frontend/vercel.json` — SPA rewrite + security headers (existing).
- `frontend/vite.config.js` — validates `VITE_API_BASE_URL`, bakes API-origin CSP `connect-src` (existing).
- `backend/main.py` — FastAPI app entrypoint (`app`), auto-detected by Vercel native Python/FastAPI runtime.
- `backend/vercel.json` — minimal function config (bundle excludes for tests/venv).
- `backend/.python-version` — pins Python 3.12.
- `backend/requirements.txt` — Python dependencies.
- `backend/.env.example` — safe env var template.

## 1) Frontend Vercel project (Project A)

### Dashboard settings (exact)
- **Framework Preset:** Vite
- **Root Directory:** `frontend`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** `npm ci`
- **Node.js Version:** 22.x (matches CI)

### Frontend environment variables
| Name | Required | Value / notes |
|---|---|---|
| `VITE_API_BASE_URL` | Yes | `https://<your-backend-project>.vercel.app/api/v1` (must be HTTPS; build fails for non-local HTTP) |

### Frontend notes
- SPA routing is handled by `frontend/vercel.json` rewrite to `/index.html`.
- Direct links/refresh for attendee/organizer/admin routes work through the rewrite.
- `VITE_API_BASE_URL` is baked at build time; redeploy frontend after backend URL changes.
- Security headers are set by `frontend/vercel.json`. The Vite build also injects a CSP meta tag restricting `connect-src` to the configured API origin.

## 2) Backend Vercel project (Project B)

### Dashboard settings (exact)
- **Framework Preset:** Other
- **Root Directory:** `backend`
- **Build Command:** *(leave empty / default)* (Vercel installs `requirements.txt`)
- **Output Directory:** *(leave empty)*
- **Install Command:** *(leave empty / default)*
- **Python Version:** 3.12 (via `backend/.python-version`; confirm in Vercel runtime settings)

### Backend environment variables (names)
Set values in Vercel Project B Environment Variables (Production/Preview/Development as appropriate). **Never commit values.**

| Name | Required | Notes |
|---|---|---|
| `APP_ENV` | Yes | `production` |
| `DEBUG` | Yes | `false` |
| `DATABASE_URL` | Yes | Existing Neon PostgreSQL URL. Use Neon **pooled** connection endpoint for serverless. Must include TLS (`sslmode=require` or `verify-full`). Do not print or commit. |
| `EVENTIFY_JWT_SECRET` | Yes | Existing strong secret (>=32 chars). Do not regenerate/rotate without a planned session-invalidation window. |
| `EVENTIFY_QR_SECRET` | Recommended | Separate strong secret (>=32 chars), different from JWT secret. |
| `FRONTEND_URL` | Yes | `https://<your-frontend-project>.vercel.app` |
| `FRONTEND_BASE_URL` | Recommended | Same HTTPS frontend origin (takes precedence). |
| `CORS_ORIGINS` | Yes | `https://<your-frontend-project>.vercel.app` (comma-separated if multiple; HTTPS only in production). |
| `TRUSTED_PROXIES` | Usually empty | Leave empty on Vercel unless you place a trusted proxy you control in front and understand XFF. Never `0.0.0.0/0` or `*`. |
| `TRUSTED_PROXY_HOPS` | Yes (Vercel) | `1` — trusts the rightmost XFF hop added by Vercel so per-client rate limiting works. Keep `0` when using explicit `TRUSTED_PROXIES` CIDRs. |
| `DB_NULL_POOL` | Yes (Vercel) | `true` — disables SQLAlchemy connection pooling across frozen serverless invocations. |
| `DB_POOL_SIZE` | No | Ignored when `DB_NULL_POOL=true`. |
| `DB_MAX_OVERFLOW` | No | Ignored when `DB_NULL_POOL=true`. |
| `DB_POOL_TIMEOUT_SECONDS` | No | Ignored when `DB_NULL_POOL=true`. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | Default 30. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | No | Default 7. |
| `AUTH_RATE_LIMIT_ENABLED` | Yes | `true` (production requires true). |
| `AUTH_RATE_LIMIT_ATTEMPTS` | Optional | Default 10. |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | Optional | Default 60. |
| `API_RATE_LIMIT_ENABLED` | Yes | `true` (production requires true). |
| `API_RATE_LIMIT_ATTEMPTS` | Optional | Default 120. |
| `API_RATE_LIMIT_WINDOW_SECONDS` | Optional | Default 60. |
| `RATE_LIMIT_STORE` | Recommended (Vercel) | `upstash` for distributed rate limits across serverless instances. `memory` is local/per-instance only. |
| `UPSTASH_REDIS_REST_URL` | When `RATE_LIMIT_STORE=upstash` | Upstash Redis REST URL (secret-ish; do not commit). |
| `UPSTASH_REDIS_REST_TOKEN` | When `RATE_LIMIT_STORE=upstash` | Upstash Redis REST token (secret). |
| `EMAIL_PROVIDER` | Yes | `none` until verified. Use `resend` for Vercel serverless (HTTPS). Use `smtp` only on hosts that allow outbound SMTP. |
| `EMAIL_INLINE_DELIVERY` | Yes (Vercel SMTP) | `true` for SMTP on serverless. Resend is always sent inline. |
| `RESEND_API_KEY` | When `EMAIL_PROVIDER=resend` | Resend API key (secret). Do not commit. |
| `SMTP_HOST` | When SMTP enabled | `smtp.gmail.com` for Gmail SMTP. |
| `SMTP_PORT` | When SMTP enabled | `587` (STARTTLS) or `465` (SSL). |
| `SMTP_USERNAME` | When SMTP enabled | Gmail sender address. |
| `SMTP_PASSWORD` | When SMTP enabled | Gmail App Password (secret). Never commit. |
| `SMTP_USE_TLS` | When SMTP enabled | `true` for port 587. |
| `SMTP_USE_SSL` | When SMTP enabled | `false` for port 587 (`true` only for port 465). |
| `SMTP_FROM_EMAIL` | When SMTP enabled | Sender email. |
| `EMAIL_FROM_NAME` | Optional | `Eventify`. |
| `EMAIL_REPLY_TO` | Optional | Support/reply address. |
| `QR_CHECKIN_EARLY_MINUTES` | Optional | Default 120. |
| `QR_CHECKIN_LATE_MINUTES` | Optional | Default 180. |

## 3) Neon database (existing)

- Do **not** create/reset/seed/migrate production during this preparation.
- Use the existing Neon project. Prefer Neon **pooled** connection endpoint for serverless Vercel functions.
- Ensure `sslmode=require` (or stricter) in `DATABASE_URL`.
- Run migrations manually only after backup/approval: `cd backend && alembic upgrade head` against the target DB (operator action, not Vercel build).
- Backup/restore procedure: see `docs/DATABASE_BACKUP.md`.

## 4) Vercel serverless compatibility (important)

| Area | Status | Notes |
|---|---|---|
| FastAPI app | Compatible | Native Vercel FastAPI runtime auto-detects `main.py` (`app`) with `fastapi` in requirements. |
| Python 3.12 | Compatible | Pinned by `backend/.python-version`. |
| DB connections | Compatible with config | Set `DB_NULL_POOL=true` and use Neon pooled endpoint. Without this, serverless instances can exhaust connections. |
| Migrations | Manual/external | Do not run Alembic automatically on serverless startup. Run manually before deploy after backup. |
| Rate limiting | Compatible with Upstash | Set `RATE_LIMIT_STORE=upstash` with Upstash REST URL/token for distributed limits. If Upstash is selected but unavailable, requests fail closed (503) rather than bypassing limits. `memory` remains for local/dev. |
| Email (SMTP) | Blocked on Vercel serverless | Vercel serverless blocks outbound SMTP ports (25/465/587). Existing Gmail SMTP code is preserved for non-serverless hosts. |
| Email (Resend HTTPS) | Compatible | Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, and verified sender/from address. Uses HTTPS (`https://api.resend.com/emails`), no SMTP ports. |
| QR generation | Compatible | Pure request/response, no filesystem dependency. |
| File uploads | Not applicable | No file upload feature present. |
| Background tasks/schedulers | Limited | No APScheduler/Celery. Only email had a background worker; inline mode covers serverless. |
| Filesystem | Compatible | No persistent writes required. `/tmp` is only ephemeral if ever used. |
| Cold starts | Expected | First request after idle may be slower; keep dependencies minimal. |
| CORS | Compatible | Controlled by `CORS_ORIGINS`/`FRONTEND_URL` env vars. |
| HTTPS/camera | Compatible | Vercel provides HTTPS; browser QR camera requires HTTPS secure context (satisfied). |

## 5) Upstash Redis setup (distributed rate limiting)

1. Create an Upstash account and a Redis database (free tier is sufficient for low traffic).
2. Copy the **REST URL** and **REST TOKEN** from the database details (do not commit).
3. Set Vercel backend env vars: `RATE_LIMIT_STORE=upstash`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.
4. Keep `AUTH_RATE_LIMIT_ENABLED=true` and `API_RATE_LIMIT_ENABLED=true`.
5. Set `TRUSTED_PROXY_HOPS=1` on Vercel so rate limits key by real client IP (Vercel appends XFF).
6. If Redis is unavailable while `RATE_LIMIT_STORE=upstash`, the API fails closed for rate-limited endpoints (503) instead of silently bypassing limits.

Local development: leave `RATE_LIMIT_STORE=memory` (default).

## 6) Resend setup (production email)

1. Create a Resend account and verify a sender domain/email (Resend requires verified sender).
2. Create an API key (secret; do not commit).
3. Set Vercel backend env vars: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `SMTP_FROM_EMAIL`/`EMAIL_FROM_ADDRESS` to the verified sender, `EMAIL_FROM_NAME=Eventify`.
4. Keep `EMAIL_PROVIDER=none` until you are ready to test. Run an explicitly approved test after deploy.
5. Gmail SMTP remains supported (`EMAIL_PROVIDER=smtp`) for local/VM hosts; do not use SMTP on Vercel serverless.

## 7) Email on Vercel (important)

- **Gmail SMTP (`EMAIL_PROVIDER=smtp`) is preserved** for local/VM/non-serverless hosts.
- **Vercel serverless blocks outbound SMTP ports 25/465/587.** Therefore Gmail SMTP is not a viable path on Vercel serverless backend.
- **Resend HTTPS (`EMAIL_PROVIDER=resend`) is implemented** as the serverless-compatible option (no new Python dependency; uses existing `httpx`). Requires `RESEND_API_KEY` and a verified sender in `EMAIL_FROM_ADDRESS`/`SMTP_FROM_EMAIL`.
- Safe rollout: deploy with `EMAIL_PROVIDER=none`, verify health/auth/booking, then configure Resend (or another approved HTTPS provider) and run an explicitly approved test.
- Do not print or commit API keys. Do not remove SMTP code.

## 8) Post-deploy smoke checklist (manual, after explicit approval)

- `GET https://<backend>/api/v1/health` returns 200.
- `GET https://<backend>/api/v1/health/ready` returns 200 when DB reachable.
- Frontend loads over HTTPS; no CORS or mixed-content errors.
- Register/login/logout/refresh flow works.
- Event browse/detail/booking/demo payment/ticket download works.
- Organizer/admin login and dashboards work.
- QR scan works on HTTPS device camera (front/back as supported by device).
- Password reset/verification links point to frontend HTTPS origin.
- If SMTP enabled: approved test email arrives and links open frontend.

## 9) Rollback

- Frontend: redeploy previous Vercel deployment.
- Backend: redeploy previous Vercel deployment; keep env vars unchanged.
- DB: restore Neon PITR/branch backup (never destructive downgrade in production).

## 10) Exact deployment order (when approved)

1. Confirm Neon backup/PITR and migration head.
2. Create Vercel backend project (root `backend`), set env vars, deploy.
3. Verify backend `/api/v1/health` and `/api/v1/health/ready`.
4. Create Vercel frontend project (root `frontend`), set `VITE_API_BASE_URL`, deploy.
5. Update backend `FRONTEND_URL`/`FRONTEND_BASE_URL`/`CORS_ORIGINS` to real frontend URL; redeploy backend.
6. Run manual smoke checklist.
7. Enable SMTP only after explicit verification.

No secrets are included in this document.

## 11) Step 11 — Neon backup & migration verification (2026-12-17)

### Backup (completed, read-only)
- Source: existing Neon PostgreSQL (production). Database name `eventify`, PostgreSQL 17.12, SSL on endpoint (`sslmode=require`).
- Tooling: `pg_dump` 18.7 (`/usr/lib/postgresql/18/bin/pg_dump`), custom format (`-Fc`), `--no-owner --no-privileges`.
- Connection used for backup: direct Neon endpoint (non-pooler host) with the same credentials from `backend/.env`; password passed via environment, not CLI args. No credentials printed.
- Backup file (outside repo, mode 0600):
  - `/tmp/eventify-neon-backup-20261217T143715Z/eventify_neon_prod_20261217T143715Z.dump`
  - Size: 82189 bytes
  - SHA-256: `68ebb4d4276ce610a138e6d6cf073ccc2b57e51df258defab3734bf9f612e06b`
  - Metadata: `/tmp/eventify-neon-backup-20261217T143715Z/backup_meta.json` (no secrets)
- Integrity: `pg_restore --list` succeeded; 19 table-data entries covering all public application tables.

### Restore verification (completed, isolated local DB only)
- Target: disposable local PostgreSQL 18 cluster on a Unix socket under `/tmp/eventify-step11-restore` (not Neon, not production). Created and destroyed during verification.
- Command: `pg_restore --no-owner --no-privileges -d eventify_restore ...` (exit 0).
- Result: restored row counts matched production row counts exactly for all tables; Alembic version `f1a2b3c4d5e6`; key integrity checks passed (no orphan user/event/registration/ticket/payment/check-in references, no seat mismatches).

### Alembic migration verification
- Production DB Alembic revision (read-only): `f1a2b3c4d5e6` (head).
- Local migration head: `f1a2b3c4d5e6` (single head; chain: 3ae253bd2654 → b7c8d9e0f1a2 → c9d0e1f2a3b4 → d1e2f3a4b5c6 → f1a2b3c4d5e6).
- Pending migrations: **none**.
- `alembic current` / `alembic heads` against the isolated restored DB confirmed head.
- No migration was executed against production. No `alembic upgrade head` was run against Neon.

### Rollback strategy
- App: redeploy previous Vercel deployment (frontend/backend independently).
- DB: restore from Neon PITR/branch or restore the verified logical dump to a **new non-production** Neon branch first, validate, then follow approved Neon restore workflow. Never restore into production in place without an explicit approved plan.
- Never run destructive downgrade on production.

### Production data integrity checklist (verified read-only 2026-12-17)
- Row counts (all tables): alembic_version=1, booking_items=0, bookings=0, categories=10, event_images=0, events=26, favorites=1, notifications=4, organizers=2, payments=0, registrations=3, reviews=1, ticket_checkins=0, ticket_scans=0, ticket_types=36, tickets=5, users=7, venues=8, waitlist_entries=0.
- Orphans: none for user/event/category/venue/booking/registration/ticket/payment/check-in/favorite/notification/review/waitlist relations checked.
- Duplicates: none (ticket/registration/booking numbers, payment provider refs, ticket check-ins, user emails).
- Seat consistency: 0 mismatches.
- Status distributions: events published=26; registrations confirmed=2/cancelled=1; tickets issued=3/void=2; users attendee=5/organizer=2.
- Note: `events.organizer_id` references `users.id` (all 26 valid); it does not reference `organizers.id`.

### Remaining manual actions (before production migration/deploy)
1. Move the `/tmp` backup to an approved secure backup location with restricted access/retention; keep checksum record.
2. Confirm Neon PITR/branch restore window and tested restore workflow in Neon console (no paid resource creation without approval).
3. Run `alembic upgrade head` only on an approved staging/restore target first if future migrations appear; never on production without backup + approval.
4. Set Vercel env vars (`DB_NULL_POOL=true`, pooled Neon URL, rate-limit/email secrets) and deploy only after approval.
5. Run post-deploy smoke checklist.
