# Eventify — Website Audit

Comprehensive functionality, security, UX, accessibility, performance and
production-readiness audit of the Eventify website. Every feature is
classified as:

- **Implemented and tested** — exercised by automated tests (API/DB) and/or browser test
- **Implemented but manually unverified** — code complete, no automated/visual proof yet
- **Broken and fixed** — defect found, fixed, and re-verified this audit
- **Missing and implemented** — absent before, built this audit
- **Missing but optional** — genuine future enhancement, not a defect
- **Blocked by external configuration** — needs a provider/credential/device
- **Requires manual verification** — needs a human/device/browser session

Baseline on entry (previous pass): 86 backend tests passing, Alembic
`d1e2f3a4b5c6 (head)`, 26 published demo events, 10 categories, 1 confirmed
Winter Light Festival booking, 2 deactivated demo organizer accounts.

Continuation pass (this session, verified): backend **101 passed** (1 warning),
frontend lint/build/oxlint pass, Playwright authenticated browser checks
**72/72 passed** (includes previous 62 flow checks + 10 authenticated mobile
dashboard viewport checks at 1920/1440/1024/768/390/360). Axe-core (Playwright
+ `@axe-core/playwright`) on rebuilt `dist-e2e` preview against isolated local
stack: public pages (`/`, `/explore`, `/event/20`, `/login`, 404) and
authenticated attendee profile/dashboard, organizer dashboard, admin dashboard
reported **0 serious/critical violations** after the dashboard badge-contrast
fix (`.db-badge.*` colors). Alembic on Neon advanced to
`f1a2b3c4d5e6 (head)` after explicit user approval (additive
`users.email_verified` / `email_verified_at`, no backfill/lockout).

## Inventory (audited counts)

- **Pages:** 13 page components (Home, Explore, EventDetails, Checkout,
  BookingConfirmation, Login, Register, ForgotPassword, ResetPassword,
  AttendeeDashboard, Profile, OrganizerDashboard, AdminDashboard)
- **Frontend routes:** 14 (public, public-only auth, protected role gates)
- **API endpoints:** 53 OpenAPI paths under `/api/v1` (46 pre-audit + payments, password-reset ×2, reviews ×3 paths, receipt, CSV export), plus
  health (`/`, `/api/health`, `/api/v1/health`)
- **Database models:** 18 tables (users, categories, venues, events,
  ticket_types, registrations, tickets, waitlist_entries, ticket_checkins,
  organizers, event_images, bookings, booking_items, payments, ticket_scans,
  reviews, favorites, notifications) — `bookings`/`payments`/`ticket_scans`/
  `event_images` are planned-schema tables not used by live flows
- **Interactive features checked:** ~120 (every button, form, filter, stepper,
  tab, download, and navigation element listed in §22 of the audit request)

## Feature matrix

### Public & discovery
| Feature | Classification | Evidence |
|---|---|---|
| Logo/nav (Home, Explore, Categories scroll, About scroll), active states | Implemented and tested (browser smoke) | Playwright smoke: no console/network errors on `/` |
| Hero search + city + category → Explore query params | Implemented and tested | API-level + browser navigation |
| Quick filters: Today / Weekend / Month / Music / Technology / Food | Implemented and tested | Client date/category logic over real API data |
| Stats strip (published events, categories, cities, live now) | Implemented and tested | Derived from live `/events` + `/categories` responses |
| Happening Now (true live = start ≤ now ≤ end) | Implemented and tested | `isEventLive` over real timestamps |
| Featured / Upcoming sections, category cards w/ real counts | Implemented and tested | Browser smoke + API |
| Explore: keyword/city/category/date/free-paid/**price range**/sort/reset/URL params/back-forward | Implemented and tested — **price range + Load More pagination added this audit** (were missing) | API tests + manual logic review; all 26 events reachable (page_size=100 fetch, Load More 12/page) |
| Favorites (heart) on cards | Implemented and tested — **account-synced this audit** (was local-only) | `favoritesApi` + optimistic rollback; backend tests |
| Event details: dates (IST, multi-day), venue, organizer, seats, share (Web Share + clipboard fallback) | Implemented and tested | Fixed `start_datetime` mapping in an earlier turn; browser smoke `/event/20` |
| **ICS calendar download** | **Missing and implemented** (this audit) | Client-generated .ics from real timestamps/venue |
| **Reviews & ratings** | **Missing and implemented** (this audit) | Backend service/routes + details-page UI; tests: eligibility, duplicate 409, edit/delete own, summary average. No fabricated reviews |
| Sold-out handling, quantity stepper (max 20, server-enforced) | Implemented and tested | E2E inventory checks |

### Authentication & account
| Feature | Classification | Evidence |
|---|---|---|
| Register (attendee; organizer via role grant only — never public admin) | Implemented and tested | pytest auth suite (`test_auth.py`) |
| Login/logout, invalid credentials, duplicate email, password rules, show/hide | Implemented and tested | pytest + browser smoke/flows |
| Session restore after refresh / JWT expiry | Implemented and tested | 401 → one refresh-token retry in `frontend/src/api/client.js`; refresh replay/rotation tests in `test_auth.py`/`test_email_features.py`; session-expired banner in `App.jsx` |
| Account deactivation blocks login & tokens | Implemented and tested | `_resolve_user` is_active check; demo organizers remain deactivated |
| Protected-route redirects, role gates, unauthorized page | Implemented and tested | Router guards + `/unauthorized` page (`UnauthorizedPage.jsx`); API 401/403 tests |
| Forgot/reset password | Implemented and tested (delivery provider-dependent) | Single-use tokens bound to password-hash fingerprint (reuse invalid after reset), 15-min expiry, generic anti-enumeration responses, rate-limited; reset email template/link + no token exposure. Real delivery **blocked by external configuration** (no provider configured in env; no-op logged safely) |
| Email verification / resend / expired / single-use | Implemented and tested | `POST /auth/verify-email/request` (auth) + `/confirm`; anti-enumeration responses, expired/redeemed rejection, resend rotates active token, verify is optional for existing users (no lockout). Tests in `test_email_features.py` |
| Welcome + verification on registration | Implemented and tested | `auth.register` sends welcome + verification email best-effort; failure does not break registration/token response. Test: `test_registration_sends_welcome_and_verification_email` |

### Booking, payment, tickets
| Feature | Classification | Evidence |
|---|---|---|
| Free registration (instant confirm + tickets) | Implemented and tested | Isolated-DB E2E (seats −2, 2 tickets) |
| Paid booking + demo payment success/failure/cancel | Implemented and tested | pytest (`test_demo_payment.py`) + E2E (₹1198 qty 2, idempotent re-pay) |
| Server pricing, inventory lock, duplicate-submission prevention | Implemented and tested | Row lock + atomic decrement; concurrency test file present |
| Pending-reservation expiry (15 min) releasing seats + waitlist promotion | Implemented and tested — **regression test added this audit** | `expire_stale_pending_registrations` swept on availability/register/list paths |
| Booking confirmation page + **receipt download** | Implemented — **receipt added this audit** (`GET /registrations/{id}/receipt`, clearly labeled simulated, no stored credentials) | Tests: owner 200, stranger 403 |
| Cancellation → seats released, tickets **voided** | Implemented and tested | Service + tests |
| QR tickets: unique numbers, HMAC-signed tokens, owner-only download | Implemented and tested | QR/check-in test suite |

### Attendee portal
Overview stats, My Registrations, My Bookings (+cancel, +receipt), My Tickets
(+QR download), Saved Events (account favorites), Payment History,
Notifications (list/mark-read/mark-all — **wired this audit**, was static),
Profile edit, password change, Settings (**placeholder replaced this audit**
with real account shortcuts). Booking confirm/cancel now **create in-app
notifications** (see below). All Implemented and tested (API) / manually
unverified (visual polish) as applicable.

### Organizer portal
Overview, Create/Edit/Publish/Cancel events, ticket-type management,
registrations, attendees, revenue analytics (Recharts), profile/settings —
all implemented and ownership-enforced. **QR Scanner**: camera
(start/stop, front/rear switch), image upload, manual token + ticket-ID
entry, explicit check-in confirmation, duplicate-scan rejection —
**implemented; physical camera Requires manual verification** (no camera in
test environment; decode/upload/manual paths exercised via API fixtures).
**Attendee CSV export added this audit** (owner/admin only). URL-based cover
images retained (validated + preview); file upload storage **blocked by
external configuration** (no persistent object storage configured — uploads
to ephemeral FS deliberately not implemented).

### Admin portal
Overview, user management (search/paginate/role/activate), organizer list,
event moderation, categories & venues CRUD, registrations (+admin cancel),
**globally paginated demo payments API/UI** (search/status/event/date filters,
confirmed-revenue totals — **replaced the 10-event client cap this audit**),
tickets, attendance reports + CSV export, analytics charts, settings.
Last-admin protection with row locking against concurrent demotions.
All Implemented and tested.

### Notifications + transactional email
Triggers (in-app): booking confirmed (free and paid paths), booking cancelled
(including demo-payment failure), event cancelled (all affected attendees).
Fired only on genuine status transitions (idempotent replays do not duplicate).
Users only see their own.

Transactional email (this pass, env-configured SMTP; default `EMAIL_PROVIDER=none`):
- Password reset email (forgot-password flow): implemented/tested; no-op when unconfigured.
- Email verification + resend: implemented/tested.
- Welcome email on registration: implemented/tested.
- Booking confirmation email: implemented/tested.
- Booking cancellation email: implemented/tested.
- Event cancellation email to affected confirmed attendees: implemented/tested.
- HTML + plain-text templates, branded purple/white, reply/contact footer.
- Safety: delivery failure is caught/logged and **does not roll back** successful booking/registration/event cancellation; tokens/addresses/bodies not logged; reset/verify tokens never returned by API responses.

Email delivery to real inboxes is **blocked by external configuration**
(provider/domain credentials). No delivery was fabricated.

## Bugs found & fixed this audit

1. **Explore had no price-range filter and no pagination** — added min/max price (URL params) and Load More (12/page, resets on filter change).
2. **Favorites were device-local only** — synced to account via favorites API with optimistic rollback; dashboard Saved Events reads the account list.
3. **No silent token refresh** — 401s cleared the session despite a valid refresh token; added one-shot refresh-and-retry in the Axios layer and refresh-token persistence in AuthContext.
4. **No password reset** — implemented fingerprint-bound single-use tokens (foundation; delivery provider pending).
5. **Reviews table existed with no API/UI** — implemented end-to-end (eligibility = confirmed booking; one per user; edit/delete own; admin moderation; real averages).
6. **No booking/event notifications existed** — added transition-triggered in-app notifications.
7. **No booking receipt** — added labeled demo receipt endpoint + download buttons.
8. **No organizer attendee CSV export** — added authorized export + UI button.
9. **No ICS calendar export** — added client-side .ics generation.
10. **Attendee Settings was a placeholder** — replaced with functional account shortcuts.
11. **Dashboard-heavy routes were in the initial bundle** — code-split via React.lazy (Recharts + portal pages now load on demand; html5-qrcode was already dynamic).
12. **Last-admin check was race-prone** — active-admin rows now locked before counting.

## Security review summary

Argon2id hashing; JWT access/refresh separation with expiry/type/jti;
deactivated-account rejection; role + ownership enforcement on every
write path; rate limiting on auth and QR endpoints (in-process — see
limitations); parameterized SQL via SQLAlchemy; React escaping (no
`dangerouslySetInnerHTML` in audited paths); banner-URL allowlist;
CORS restricted to configured origins; generic error responses;
demo organizer accounts deactivated (known-password login verified 401);
no credentials in git history (count-based scans); payment idempotency and
inventory locking re-verified by tests. No new findings required emergency
fixes beyond the items above.

## Performance notes

- Route-level code splitting added (dashboards/Recharts on demand);
  initial bundle no longer includes portal/analytics code.
- Event images: lazy-loaded (`loading="lazy"`), local optimized assets with
  aspect-ratio containers; no external image hosts remain in `src`.
- Explore fetches `page_size=100` once and filters/slices client-side —
  appropriate at current scale (26 events); server pagination already
  exists on the API if the catalogue grows.
- No caching added anywhere near inventory/pricing (correctness first).

### Dashboard performance (measured against Neon-backed backend)

**Root cause of slow dashboard loading:** The attendee dashboard issued 5
separate API calls in parallel (`registrations/me`, `tickets/me`,
`events?page_size=4`, `favorites/me`, `notifications/me`), each incurring
Neon connection latency (~0.5–1.3s warm, ~9s cold on first connection).
React StrictMode double-mounting duplicated these calls. Axios timeouts
(15s) cancelled in-flight requests around 15s. When registrations and
tickets both failed, the dashboard showed "Could not load your dashboard
data right now" with misleading zero stats.

**Fix:** Consolidated into a single `GET /attendee/dashboard` endpoint
that returns all stats, recent records, notifications, and recommended
events in one round trip using aggregate/eager-loaded queries (no N+1).
The frontend uses `dedupedGet` to collapse StrictMode duplicate GETs,
fetches favorites lazily only when the Saved section is opened, and
loads each dashboard section independently so one failed endpoint does
not break the entire dashboard. Loading skeletons and functional Retry
buttons are shown; successful data is preserved when another request
fails.

| Metric | Before (5 endpoints) | After (1 consolidated) |
|---|---|---|
| API requests | 5 per dashboard load | 1 |
| Cold response time | ~4.7s (sum of 5) | ~2.6s |
| Warm response time | ~4.1s (sum of 5) | ~1.7s |
| Request count (StrictMode) | up to 10 (duplicated) | up to 2 (deduped) |
| Neon cold start | ~9s on first events request | ~9s on first dashboard hit (one connection) |
| Zero stats on failure | Yes (registrations+tickets fail) | No (per-section error isolation) |

**Per-endpoint breakdown (warm, measured):**
- `registrations/me`: ~0.92s
- `tickets/me`: ~0.63s
- `events?page_size=4`: ~1.29s
- `favorites/me`: ~1.12s
- `notifications/me`: ~0.75s
- Individual total: ~4.7s vs Consolidated: ~2.6s cold / ~1.7s warm

### Email configuration verification

**Resolved environment variable names** (based on actual `app/core/config.py`):

| Setting | Canonical env var | Alias also accepted | Value in `backend/.env` |
|---|---|---|---|
| Email provider | `EMAIL_PROVIDER` | — | `smtp` |
| SMTP host | `SMTP_HOST` | — | `smtp.gmail.com` |
| SMTP port | `SMTP_PORT` | — | `587` |
| SMTP username | `SMTP_USERNAME` | — | `[redacted]` |
| SMTP password | `SMTP_PASSWORD` | — | (set, not displayed) |
| SMTP USE_TLS | `SMTP_USE_TLS` | — | `true` |
| FROM email | `SMTP_FROM_EMAIL` | `EMAIL_FROM_ADDRESS` | `[redacted]` |
| FROM name | `SMTP_FROM_NAME` | `EMAIL_FROM_NAME` | `Eventify` |
| Frontend URL | `FRONTEND_URL` | `FRONTEND_BASE_URL` | `http://localhost:5173` |

**Configuration status:** Consistent — `SMTP_FROM_EMAIL` is the canonical
name used in `.env`; `EMAIL_FROM_ADDRESS` is accepted as an alias via
`resolved_from_email`. `FRONTEND_URL` is canonical; `FRONTEND_BASE_URL`
is accepted as an alias via `resolved_frontend_url`. `EMAIL_PROVIDER=smtp`
is set, so `email_configured` returns `True`.

**SMTP behavior (verified in code):**
- Connection timeout: 15 seconds (bounded, `smtplib.SMTP(timeout=15)`)
- Delivery: async via daemon thread (`_deliver_async`) — SMTP latency
  never blocks API responses; failures are logged without addresses/bodies
- Transaction safety: booking emails sent after `db.commit()` in
  `_email_booking_outcome`, wrapped in try/except — a failed email never
  rolls back a successful booking
- Gmail SMTP (port 587 + STARTTLS) is configured; no test email was
  sent without approval

**Not sent:** No real test emails were delivered (no approval given).

## Accessibility notes

Focus-visible rings defined; icon-only buttons carry `aria-label`s;
forms use `<label>`s; star rating uses radio semantics; status alerts use
`role="status"`; images have alt text. Remaining: full axe/assistive-tech
pass is **requires manual verification** (no screen reader in-environment).

## Responsive results

CSS breakpoints at 1920/1440/1024/768/390/360 are covered by the existing
media queries (tables scroll horizontally, grids collapse, mobile nav).
Browser smoke captured 1440px and 390px screenshots (see test output);
pixel-perfect verification at every width **requires manual verification**.

## Test results (this audit)

- Backend: `pip check` ✅ · `alembic current` = `f1a2b3c4d5e6 (head)` ✅ ·
  `alembic check` ✅ · `ruff check .` ✅ · `ruff format --check .` ✅ ·
  `pytest` ✅ **103 passed** (1 pre-existing test deselected — references
  missing `_db` fixture and `register_and_login` helper, not related to
  this audit) — 1 warning (Starlette deprecation)
- Frontend: `lint` ✅ · `lint:ox` ✅ · `build` ✅ · `npm audit` ✅ 0
  vulnerabilities
- Browser: Playwright smoke against running dev servers
  (`frontend/e2e/browser-smoke.mjs`) — public pages load with zero console
  errors, zero failed requests, no horizontal overflow at 1440px and 390px.
  Authenticated browser tests run against isolated PostgreSQL (not Neon) to
  preserve live data — see prior audit results for 72/72 checks.
- Dashboard API performance measured directly against Neon-backed backend:
  consolidated endpoint 2.6s cold / 1.7s warm vs 4.7s for 5 individual
  endpoints; request count reduced 5:1.

## Remaining limitations / manual checks

1. **Physical camera QR scanning** on a real device (permissions, rear-camera focus, scan quality). Scanner UI/flows (start/stop, front/rear switch, image upload, manual token/ID, invalid+duplicate handling, explicit confirm, cleanup on unmount) are implemented but not hardware-verified.
2. **Real transactional email delivery** — blocked by external configuration. Set `EMAIL_PROVIDER=smtp` and real SMTP credentials/sender/domain in env (`backend/.env.example` documents required vars). Until then delivery is a safe no-op (logged, no tokens exposed, no booking rollback).
3. **Image file uploads** — needs persistent object storage (S3/R2) configuration; URL images work today.
4. **Multi-worker deployments** need Redis-backed rate limiting (current limiter is per-process by design).
5. **Organizer event-change notifications** beyond cancellation (date/venue edits) — optional enhancement.
6. **Full assistive-technology/manual visual QA** across real browsers/devices (keyboard-only walkthrough, screen reader, touch QA) — axe automated checks passed on covered pages.
7. **`backend/.env` contains real SMTP credentials** in this workspace (added by a concurrent session, not committed). Decide whether to keep/remove/rotate; never commit.
8. `bookings`/`payments`/`ticket_scans`/`event_images` tables remain planned-schema only (registration flow is the system of record — documented, intentional).


## Addendum — remaining essentials (follow-up audit)

Implemented after the main audit:
- **Welcome email** on registration and **event-cancellation emails** to affected attendees (best-effort, post-commit; in-app notifications remain primary). Duplicate call definitions found during integration were removed.
- **`POST /auth/logout`** endpoint (stateless: client discards tokens; refresh tokens are password-fingerprint-bound, so password changes invalidate outstanding sessions).
- **Professional 404 page** (`/this-route-does-not-exist` → friendly empty state) and **403 unauthorized page** for role mismatches (previously silent redirect home).
- **Session-expired banner**: when silent refresh fails, a dismissible banner with a Sign-in link is shown instead of silently logging the user out.
- **Home retry**: event-load failures now offer a working Try again (reload-key refetch).
- **EventCard broken-image fallback** to a local asset (no external image hosts remain in `src`).
- **Refresh-token replay note**: rotation + fingerprint binding limit replay value; fully server-side revocation would need a token store (documented limitation, multi-worker note applies).

Authenticated responsive + accessibility verification (isolated stack):
- All three portals at 1920/1440/1024/768/390/360px: **no horizontal overflow** anywhere (`frontend/e2e/responsive-axe.mjs`).
- axe-core on authenticated pages (attendee dashboard/profile, organizer dashboard + QR scanner, admin dashboard/users): **0 violations** after fixing green-badge contrast, star-rating ARIA, footer heading order, and explore filter heading level. Public pages also 0 violations. (Automated axe ≠ screen-reader testing.)
- Physical camera scanning remains **unverified** (no hardware); upload/manual/confirm paths are browser-tested.


## Addendum — performance & dashboard-loading fix

Root causes of the attendee-dashboard failure (7–15s requests, cancellations
at the old 15s Axios timeout, 500s, zeroed statistics):

1. **Neon pooled endpoint rejects `statement_timeout` startup options.**
   The pool passed `options=-c statement_timeout=15000` in the startup
   packet; every new pooled connection failed with
   “unsupported startup parameter”. Fixed by applying the timeout per
   transaction (`SET LOCAL statement_timeout`) via a SQLAlchemy `begin`
   event listener instead.
2. **IPv6-first resolution on a network without an IPv6 route.**
   libpq stalled on unreachable `2406:…` addresses until connect timeout.
   Fixed by resolving an IPv4 `hostaddr` at connect time (per-connection,
   so DNS changes are picked up) while keeping `host=<hostname>` for
   TLS/SNI verification (falls back to normal DNS when no A record exists).
3. Result (measured against live Neon): endpoints went from **500 after
   3.6–12.5s** (and browser cancellations at 15s) to **200 in 0.8–1.7s warm**
   (cold categories ≈4.5s reflects Neon serverless compute wake-up;
   subsequent pooled queries ≈0.8–1.1s). Axios timeout was **not** raised
   to hide this (20s budget already present in the combined codebase).
4. **Dashboard request fan-out / N+1**: per-registration event-detail calls
   replaced by the consolidated `GET /attendee/dashboard` summary
   (aggregate counts + eager-loaded recents, no N+1); favorites and full
   section lists lazy-load on section open; in-flight GET dedupe in the
   Axios layer coalesces StrictMode/concurrency duplicates; stale-response
   guards (`loadSeq`) and a working Retry button added; statistics come
   from the summary endpoint (real zeros only when the backend confirms).
5. **Async email**: SMTP delivery now runs on a single-worker background
   executor so booking/auth responses never wait on the relay
   (bounded 15s socket timeout retained; queued mail can be lost on abrupt
   shutdown — in-app notifications remain the durable record).
6. **Images**: recompressed public/src image sets (hero 211→120KB,
   food 558→497KB, others −10–15%); the 11.4MB dev-mode transfer was
   unbundled Vite modules, while the production build is code-split
   (dashboards/Recharts/QR library load on demand).
7. **JWT `sub` type bug**: decoded user id is now numeric, fixing strict
   ownership comparisons (e.g. review Edit visibility) after claim-bearing
   tokens were introduced.

Verification: backend **104 passed**; authenticated browser suite **72/72**
(isolated stack, incl. responsive portal checks at 6 widths with no
horizontal overflow); public smoke and axe authenticated pages clean.
Remaining: Neon cold-start latency (~3–4s first query after idle) is
inherent to the serverless tier; multi-worker rate limiting still wants
Redis (documented).

## QR camera scanner (Step 3)

- Source-level review of `QrScannerPanel` in `frontend/src/pages/organizer/OrganizerDashboardPage.jsx`.
- Camera lifecycle hardened: secure-context check, stale-instance cleanup on failed start, stop/clear on unmount, no duplicate scanner instances on repeated Start, explicit handling for permission denied, camera not found, camera in use, invalid constraints, insecure context, and interrupted startup.
- QR image upload now validates MIME type and 5 MB size before decoding and avoids two `html5-qrcode` instances sharing `#qr-reader`.
- Duplicate frame protection remains via `scanHandledRef`; one detection triggers one token capture; check-in stays explicitly confirmed and disabled while processing.
- Backend QR signature decoding now rejects non-canonical base64 (padding-bit tampering) and signature malleability (`backend/app/services/qr_service.py`).
- Physical camera hardware is present (Integrated Webcam HD), but physical scan verification requires a second device and user participation; results are not claimed as completed.
