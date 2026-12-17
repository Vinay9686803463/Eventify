# Eventify Deployment Checkpoint (Steps 13-17)

Last updated: 2026-12-17 (local). No secrets. No production changes performed.

## Git / CI (final verification)
- Local HEAD = origin/main = `242faedad50b1c7256806060563e53ffad2222cd` (`style: format deployment prep regression tests`). Working tree clean before this checkpoint note update.
- Reviewed 5 Step 12 files are present at HEAD.
- `0d25d15` (`fix: harden trusted proxy hops and finalize deployment prep`) — GitHub Actions run `50091450743` **failed** (formatting).
- `242faed` (format fix) — GitHub Actions run `50091925617` **completed/success** (backend ✅ frontend ✅) for the exact pushed SHA.
- No force-push. No Vercel deploy, no Neon mutation/migration, no real email, no secret regeneration.

## Completed (local, verified)
- Phase 0: repo inspected; 197 backend tests passed, 1 warning, API coverage run PASS; Ruff check/format PASS; frontend ESLint+Oxlint PASS; frontend production build PASS.
- Vercel config: native FastAPI entrypoint `backend/main.py` (`app`) per Vercel docs; `backend/vercel.json` minimal functions/exclude config; `backend/.python-version` 3.12. Redundant `backend/api/index.py` removed.
- DB serverless: `DB_NULL_POOL=true` supported (NullPool); no startup migrations. Local Alembic head: `f1a2b3c4d5e6`.
- Email: SMTP preserved (`EMAIL_PROVIDER=smtp`), Resend HTTPS supported (`EMAIL_PROVIDER=resend`), inline delivery option (`EMAIL_INLINE_DELIVERY=true`).
- Rate limiting: memory default preserved; Upstash Redis REST option (`RATE_LIMIT_STORE=upstash`) fails closed when unavailable/misconfigured; `TRUSTED_PROXY_HOPS` for Vercel client-IP identification.
- Bug fixed: `_client_ip` trusted-proxy-hops indexing (returned proxy hop instead of client before trusted hop); regression tests pass.
- Permanent Neon backup (Step 11): present at `$HOME/.local/share/eventify/backups/20261217T143715Z/eventify_neon_prod_20261217T143715Z.dump` (600) with `backup_meta.json` (600), dir perms 700. SHA-256 verified: `68ebb4d4276ce610a138e6d6cf073ccc2b57e51df258defab3734bf9f612e06b` (matches recorded checksum). Same dump also exists under `/tmp/eventify-neon-backup-20261217T143715Z/`.
- Targeted regression: `tests/test_rate_limit.py tests/test_rate_limit_proxy_hops.py tests/test_resend_provider.py` PASS (37 passed).

## Blocked (external / approval required)
- No Vercel account login/auth/CLI token in this environment.
- No Upstash credentials, no Resend API key/verified sender, no production Neon runtime access.
- Actual Vercel preview/production deploy not performed.
- Real Resend/Upstash/Neon production smoke not performed.
- Production Neon Alembic revision not verified remotely (local head is `f1a2b3c4d5e6`).
- GitHub Actions for the next pushed commit must be checked.

## Required env var names (values not stored here)
Backend (Vercel): `APP_ENV=production`, `DEBUG=false`, `DATABASE_URL`, `DB_NULL_POOL=true`, `EVENTIFY_JWT_SECRET`, `EVENTIFY_QR_SECRET`, `FRONTEND_URL`, `FRONTEND_BASE_URL`, `CORS_ORIGINS`, `TRUSTED_PROXY_HOPS=1`, `RATE_LIMIT_STORE=upstash`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `AUTH_RATE_LIMIT_ENABLED=true`, `API_RATE_LIMIT_ENABLED=true`, `EMAIL_PROVIDER=resend`, `EMAIL_INLINE_DELIVERY=true`, `RESEND_API_KEY`, `SMTP_FROM_EMAIL` (or `EMAIL_FROM_ADDRESS`), `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO` (optional).
Frontend (Vercel): `VITE_API_BASE_URL=https://<backend-domain>/api/v1`.

## Next external actions
1. Create/configure Vercel backend (root `backend`) and frontend (root `frontend`) projects.
2. Create Upstash Redis + Resend verified sender; set env vars above.
3. Deploy backend preview; verify `/`, `/api/v1/health`, `/api/v1/health/ready`, auth/CORS.
4. Deploy frontend preview with real backend URL; smoke test routes/auth/booking/QR.
5. After explicit approval: promote production and run smoke checklist.
