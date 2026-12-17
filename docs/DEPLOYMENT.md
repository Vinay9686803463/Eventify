# Eventify Deployment Guide

This document describes a safe, no-cost/low-cost deployment path for Eventify **without performing a live deployment**. Steps 1–4 are verified locally; this is deployment preparation only.

## Recommended architecture (no paid services required)

| Component | Recommended option | Why |
|---|---|---|
| Frontend | Vercel (free tier) | Native Vite/React static hosting, HTTPS, SPA rewrites, simple env vars |
| Backend | Render paid web service, Railway, Fly.io, or equivalent Python host | Python/FastAPI support, HTTPS, env vars, health checks. Render free web services also sleep when idle. |
| Database | Existing Neon PostgreSQL | Already used by project; do not create new DB/reset data |
| Email | Existing Gmail SMTP (App Password) **only on a host that allows outbound SMTP** | Gmail SMTP was verified locally, but Render free web services block outbound ports 25/465/587. Use a paid/SMTP-capable host or an approved HTTPS email API provider before enabling mail in production. |
| QR scanning | Frontend HTTPS origin | Browser camera requires secure context (HTTPS/localhost) |

Alternatives considered (document only): Netlify (frontend), Cloudflare Pages (frontend), Fly.io (backend), a small VM with Nginx+Uvicorn. Choose based on team access/cost; avoid paid services unless approved.

## Pre-deployment safety checklist

- [ ] Do **not** reset or seed production Neon DB.
- [ ] Backup Neon data before first production migration (see `docs/DATABASE_BACKUP.md`).
- [ ] Confirm `alembic current`/head on a staging copy before production.
- [ ] Set `DEBUG=false`.
- [ ] Set strong existing/managed secrets via host secret manager (never commit). Do not regenerate unless intentionally rotating with a plan.
- [ ] Set `FRONTEND_URL`/`FRONTEND_BASE_URL` to the real HTTPS frontend origin.
- [ ] Set `CORS_ORIGINS` to deployed frontend origin(s) only.
- [ ] Configure SMTP env vars only on an SMTP-capable host; keep `EMAIL_PROVIDER=none` until the host/network path is verified. Render free web services cannot reach Gmail SMTP ports 25/465/587.
- [ ] Verify `/api/v1/health` and `/api/v1/health/ready`.
- [ ] Confirm camera works on HTTPS origin.

## Environment variables

### Backend (secret manager / host env vars)
Use `backend/.env.example` as the template. Required for production:
- `DATABASE_URL` = Neon PostgreSQL URL (`sslmode=require`)
- `EVENTIFY_JWT_SECRET` = existing strong secret (do not expose)
- `EVENTIFY_QR_SECRET` = existing/managed QR signing secret
- `FRONTEND_URL` = `https://<your-frontend-domain>`
- `FRONTEND_BASE_URL` = same HTTPS origin (recommended)
- `CORS_ORIGINS` = `https://<your-frontend-domain>`
- `DEBUG=false`

Recommended:
- `DB_POOL_SIZE`, `DB_MAX_OVERFLOW`, `DB_POOL_TIMEOUT_SECONDS` (defaults are safe)
- `AUTH_RATE_LIMIT_*`, `API_RATE_LIMIT_*` (enabled by default)
- Email: `EMAIL_PROVIDER`, `SMTP_*`, `EMAIL_FROM_*`, `EMAIL_REPLY_TO`

### Frontend
- `VITE_API_BASE_URL=https://<your-backend-domain>/api/v1`

## Backend deployment (Render/Railway/Fly.io example)

> SMTP note: do not use Render free web services for Gmail SMTP. Render's free tier blocks outbound traffic to ports 25, 465 and 587 (Render changelog, 2025-09-16). If SMTP is required, use a paid/SMTP-capable host or switch to an HTTPS email API.

**Build command**
```bash
pip install -r backend/requirements.txt
```

**Pre-deploy/release command (safe migration)**
```bash
cd backend && python -m alembic upgrade head
```
Run only after backup and after confirming current revision on a staging copy. Never use destructive downgrade in production.

**Start command**
```bash
cd backend && python -m uvicorn main:app --host 0.0.0.0 --port $PORT
```

For multi-worker production (only with shared rate-limit store): `gunicorn -k uvicorn.workers.UvicornWorker -w 2 -b 0.0.0.0:$PORT main:app` (run from `backend/`). Current rate limiter is in-process; keep 1 worker unless Redis/shared limiter is added.

**Health check path**
- `/api/v1/health` (liveness)
- `/api/v1/health/ready` (DB readiness)

## Frontend deployment (Vercel)

Project settings:
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Install command: `npm install`

Env var:
- `VITE_API_BASE_URL=https://<backend>/api/v1`

SPA rewrites are configured in `frontend/vercel.json`:
```json
{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
```

## Database migrations (production-safe)

1. Take/confirm Neon backup/restore point.
2. On a staging DB copy (or isolated empty DB): `python -m alembic upgrade head` and run smoke tests.
3. Verify: `python -m alembic current` and `python -m alembic heads` match.
4. During low-traffic window run `python -m alembic upgrade head` once.
5. Verify app health and key flows.
6. Rollback plan: restore from Neon backup/point-in-time restore; do not run blind downgrades on production data.

## CORS / HTTPS / camera / email

- CORS uses explicit origins from `FRONTEND_URL`/`CORS_ORIGINS`; no wildcard.
- All public production URLs must be HTTPS.
- QR camera requires HTTPS secure context (or localhost for dev).
- SMTP uses STARTTLS/SSL with certificate verification; plaintext refused.
- Email links use `FRONTEND_BASE_URL`/`FRONTEND_URL`; set to deployed HTTPS frontend.

## Logging / monitoring

- Uvicorn/FastAPI logs go to platform stdout/stderr.
- Health endpoints: `/api/v1/health`, `/api/v1/health/ready`.
- Configure platform log retention/alerts. Do not log secrets, tokens, or raw SMTP credentials.

## Rollback

- Frontend: redeploy previous Vercel build.
- Backend: redeploy previous image/commit; keep env vars unchanged.
- DB: prefer Neon restore/PITR over destructive downgrade. If a migration must be reversed, test downgrade on a copy first.
- Never reset production data.

## Post-deploy smoke checklist (manual)

- Home/Explore/Event detail load over HTTPS.
- Register/login/logout/refresh.
- Booking + simulated payment + ticket QR download.
- Organizer login + QR scanner camera permission on HTTPS mobile/desktop.
- Admin login + dashboard.
- Password reset email link points to HTTPS frontend and works.
- No console CORS/mixed-content errors.

## Rate-limit trust behind a reverse proxy

Client-supplied `X-Forwarded-For` is **not trusted by default**. If the backend
is behind a reverse proxy that needs forwarded client IPs for rate limiting,
either:

1. **Recommended:** keep Uvicorn's `--no-proxy-headers` (already in `backend/run.py`)
   and set `TRUSTED_PROXIES` to the proxy IP/CIDR only. The app then walks XFF
   right-to-left and stops at the first untrusted hop.
2. If Uvicorn proxy headers are enabled instead, keep `TRUSTED_PROXIES` empty and
   set Uvicorn's `forwarded_allow_ips` to the real proxy CIDR. Do not configure
   both trust sets to overlap, or a spoofable leftmost hop can be re-parsed.

Never set `TRUSTED_PROXIES` to `0.0.0.0/0`, `::/0` or `*`. In-process rate limits
are per worker; use a shared store before scaling to multiple workers.

## Current local release-gate result (17 December 2026)

`python3 scripts/e2e_harness.py --all` is the reproducible local gate (disposable
Unix-socket PostgreSQL, real migrations, cloned DB per suite, no Neon, no real
SMTP). Latest local run:
- Python 3.12 (`/tmp/eventify-py312/bin/python`) compileall + **187 passed**,
  1 warning (Starlette httpx testclient deprecation), **76/76** OpenAPI operations
  with a 2xx success in pytest coverage.
- Ruff check/format clean; ESLint+Oxlint clean; production build clean.
- Browser suites: smoke 8/8, authenticated 87/87, email 32/32, responsive PASS
  (all responsive + axe checks), scanner PASS (all responsive + axe checks),
  interactions PASS (28 axe scans, 0 failures; light/dark keyboard/navigation/state
  assertions completed), ui-light 258 views/258 axe scans/0 failures, ui-dark
  258 views/258 axe scans/0 failures, affected 62 views/62 axe scans/0 failures,
  axe 9 scans/0 violations, workflows 13/13, performance completed.
- A first `--all` run exposed a race in the interactions suite's "today" filter
  assertion (checked titles before filtered cards rendered); the assertion was
  fixed to wait for the filtered result count/title, and `--suite interactions`
  passed after the fix.
- Security/dependency: 24 rate-limit regressions passed; `pip_audit` reported no
  known vulnerabilities; `npm audit --audit-level=low` reported 0 vulnerabilities.
- Commit `410e1fd` (61 files) was pushed to `origin/main` by another process;
  GitHub Actions CI run 50064775212 for that commit completed **success**
  (backend + frontend). I did not push or deploy.
- Not performed/externally blocked: hosted HTTPS/CORS smoke, real SMTP send from a
  deployed host, Neon backup/restore drill on production, real device camera QA,
  screen-reader/manual device QA. Render free SMTP is blocked by provider policy.
