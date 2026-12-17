# Eventify Security Notes

## Implemented protections (current code)

### Authentication and sessions
- Password hashing: Argon2id via `pwdlib` for new hashes; legacy Werkzeug hashes still verified.
- JWT access tokens (short-lived) and refresh tokens (longer-lived) with type validation and required claims.
- Refresh tokens are bound to a password fingerprint; password changes invalidate existing refresh tokens.
- Stateless logout endpoint exists; client discards tokens. Server-side token revocation list is not implemented.
- Session-expired handling on frontend clears local session state.

### Authorization
- Role-based dependencies enforce attendee/organizer/admin access.
- Event/registration/ticket ownership checks prevent cross-user access.
- Admin self-protection and last-active-admin guard.

### Input validation and API safety
- Pydantic request schemas with `extra="forbid"` on sensitive auth payloads.
- SQLAlchemy ORM parameterized queries (no raw SQL string interpolation for user input).
- FastAPI/Pydantic validation errors return structured 422 responses without echoing secrets.
- Central exception handlers avoid stack traces/secret leakage in responses.

### Abuse/rate limiting
- In-process sliding-window rate limits for auth endpoints and selected write endpoints (attendance verify/check-in, registration/payment/cancel, reviews, favorites/notifications writes, event mutations).
- **Limitation:** in-process limiter is per worker/process; use Redis/shared store for multi-worker deployments.

### Transport/security headers
- CORS restricted to configured origins (no wildcard); credentials enabled for allowed origins only.
- Security headers added by backend middleware: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (camera self), `COOP`, `CORP`, `Cache-Control: no-store`; HSTS when request is HTTPS.
- Trusted HTTPS recommended for production; browser camera requires secure context.

### QR/tickets/bookings
- QR tokens are HMAC-signed and validated; tampered/non-canonical tokens rejected.
- Ticket check-in uses DB locking and unique attendance constraints to prevent duplicate admission races.
- Registration/payment flows use row locking/atomic updates for inventory correctness.

### Secrets and config
- Secrets loaded from env (`backend/.env` locally, host secret manager in production).
- `.env` files ignored by git; example files contain placeholders only.
- Debug defaults to false in settings; production should set `DEBUG=false`.

### Dependency/security checks performed
- `pip-audit -r backend/requirements.txt --progress-spinner off`: no known vulnerabilities (final Step 5 run).
- `npm audit --audit-level=low`: 0 vulnerabilities (final Step 5 run).

## Residual risks / manual decisions

- No CSRF cookie-auth flow is used; API uses bearer tokens. If cookie auth is added later, add CSRF protections.
- No server-side refresh-token denylist; compromised refresh token remains valid until expiry/password change.
- Rate limiting is not globally distributed.
- Security headers are a baseline; CSP should be tuned carefully with frontend hosting/CDN before strict enforcement.
- File uploads are URL-based (no object storage/upload scanning pipeline).
- Payment is simulated only; no PCI/payment gateway data handled.

## Incident/rotation notes
- Never commit `.env` or secrets.
- Rotate secrets only with a planned rollout (JWT/QR secret rotation invalidates tokens/QRs).
- After any suspected leak: rotate secret in host secret store, redeploy, invalidate sessions/passwords as appropriate.
