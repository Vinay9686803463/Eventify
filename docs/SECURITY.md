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

#### Reverse proxies and `X-Forwarded-For` (client-IP spoofing)
- The rate limiter keys on the **immediate socket peer** by default. Client-supplied
  `X-Forwarded-For` (XFF) values are **ignored** unless the peer is explicitly trusted.
- `TRUSTED_PROXIES` (default empty) is a comma-separated list of proxy IPs/CIDRs that
  are allowed to influence the client IP. Whole-internet ranges (`0.0.0.0/0`, `::/0`,
  `*`) and invalid entries are rejected at settings-validation time.
- When the peer is trusted, XFF hops are walked **right-to-left** and processing stops
  at the **first untrusted hop** (the real client). A blindly trusted leftmost value
  cannot buy a fresh bucket. Malformed/scoped addresses and an empty final hop fall
  back to the last trusted peer, so garbage cannot mint an identity.
- IPv4-mapped IPv6 addresses are normalized (e.g. `::ffff:192.0.2.2` → `192.0.2.2`);
  IPv6 zone identifiers are rejected.
- Run Uvicorn with **`--no-proxy-headers`** (as in `backend/run.py` and the E2E
  harness) so Uvicorn does not rewrite `request.client` from XFF; the application then
  owns proxy trust in one place (`TRUSTED_PROXIES`). If Uvicorn proxy headers are used
  instead, keep `TRUSTED_PROXIES` empty and set Uvicorn's `forwarded_allow_ips` to the
  real proxy CIDR — overlapping the two independent trust sets would re-parse a
  user-controlled hop. Regression coverage is in `backend/tests/test_rate_limit.py`
  (`test_spoofed_xff_is_ignored_for_untrusted_peer`, `test_xff_used_only_for_trusted_proxy`,
  `test_forwarded_chain`, `test_uvicorn_proxy_headers_and_app_trust_set_must_agree`).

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
- `pip-audit -r backend/requirements.txt` (Python 3.12 env): **No known vulnerabilities found**.
- `npm audit --omit=dev`: **0 vulnerabilities**.

### Security verification (current run, isolated loopback only)
- Rate-limit unit regressions: **24 passed** in `backend/tests/test_rate_limit.py`
  under Python 3.12 — spoofed XFF ignored, trusted-proxy chain (right-to-left,
  first-untrusted hop), malformed/scoped/IPv4-mapped addresses, multi-hop chains,
  invalid config rejection, legitimate requests, HTTP 429, expiry and concurrency.
- Uvicorn interaction: the app runs with `--no-proxy-headers`; a regression verifies
  that Uvicorn's normalized peer (first untrusted hop from the right) is returned
  verbatim and the spoofable leftmost hop is never re-parsed.
- Real-browser cross-origin/header/XSS/IDOR checks: `frontend/e2e/workflows.mjs`
  passed **13/13** against separate loopback frontend and API origins — CORS
  allow-origin, `Cache-Control: no-store`, `X-Frame-Options: DENY`,
  `Permissions-Policy: camera=(self)`, CSP (`script-src 'self'`), stored `<img
  src=x onerror=…>` review rendered as inert text, ticket/receipt/payment IDOR
  denials, untrusted XFF cannot reset the live limiter, no unexpected browser or
  network errors.
- Refresh/session flows (logout, silent refresh, stale-refresh rejection) passed in
  the authenticated (87/87) and email (32/32) browser suites.
- No real SMTP, Neon database, payment gateway, or production secrets were used.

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
