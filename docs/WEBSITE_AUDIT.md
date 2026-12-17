# Eventify — Website Audit

## Final verification — 17 December 2026

**Scope:** Steps 1–4, working tree based on `dc9551a` (`main` and `origin/main` at inspection). This section supersedes earlier counts. The previous commits already contained the core portals, transactional mail, signed QR flows, responsive layout, dark theme and accessibility work. The current review found additional data, session and lifecycle defects.

### Step 5 local release-gate addendum (same date, post-Step 4)

This addendum records the Step 5 hardening/verification pass. It does **not**
replace the physical QR/Gmail evidence from Steps 2–3.

- **Git/CI:** working changes were committed as `410e1fd` and pushed to
  `origin/main` by another process (not by this agent). GitHub Actions CI run
  `50064775212` for `410e1fd` completed **success** (backend + frontend jobs).
  Local working tree after that push contains only small uncommitted doc/test
  fixes and an interactions-suite race fix.
- **Python 3.12 / backend:** `compileall` clean. `pytest -q --api-coverage`
  passed **187 tests, 1 warning** (Starlette httpx TestClient deprecation),
  with **76/76** OpenAPI operations receiving a 2xx success during the run.
  Ruff check/format clean (migrations included).
- **Frontend:** ESLint + Oxlint clean; `npm audit --audit-level=low` 0
  vulnerabilities; production build clean (chunk-size warning only).
- **Browser harness (`scripts/e2e_harness.py --all`, disposable private
  PostgreSQL/migrations/cloned DBs, no Neon, no real SMTP):** smoke 8/8,
  authenticated 87/87, email 32/32, responsive PASS, scanner PASS,
  interactions PASS after a race fix (28 axe scans, 0 failures), ui-light
  258/258 axe clean, ui-dark 258/258 axe clean, affected 62/62 axe clean,
  axe 9/9 clean, workflows 13/13, performance completed.
- **Security/runtime:** trusted XFF handling, auth/API rate limits, CORS allow
  list, security headers, production config validation, and idempotent payment
  race coverage verified locally. Real Uvicorn (no proxy headers) returned 200
  health, 503 ready on isolated DB outage, HSTS on HTTPS health response,
  correct CORS preflight allow/deny, and trusted/malformed XFF limiter behavior.
- **Deployment blocker (external):** Render free web services block outbound
  SMTP ports 25/465/587, so Gmail SMTP cannot run on Render free tier. Hosted
  HTTPS/CORS/backup-restore and real-device QA remain external.

### Reproduced issues and fixes

| Area | Before | Verified behavior |
| --- | --- | --- |
| Session | Sign out looked successful but the API returned 401 because storage was cleared before the request interceptor ran. | The request captures the current token synchronously. Logout succeeds and clears both tokens. A late logout response cannot clear the next session. |
| Public discovery | Explore stopped at the API default of 20 out of 26. Today returned 0 instead of 1. Full-description matches could be lost when filtering shorter cards again. Home used the next six events as featured. | Catalogue reads follow API pages; the 12-card display increment stays local. Explore showed 26/26 and Today 1/1. Cards receive the saved cover; dates use the displayed Indian calendar. Home uses actual feature flags and active categories. |
| Attendee | Cancelled events could still look upcoming. Used/void tickets inflated the available count. An older upcoming booking could be absent from the recent five. | One summary request returns scoped history and the next four eligible bookings separately. Available ticket counts use confirmed, issued tickets for active published events. Used/void tickets cannot download another QR. |
| Organizer | The overview displayed `—` even with ₹2,396 confirmed. Analytics fetched 13 registration lists for 13 events. An existing 106-character description opened blank. | The managed event list aggregates counts and confirmed revenue per authorized page. The overview and analytics showed ₹2,396 for 2 registrations, with **0** extra analytics requests. Edit loads full details and leaves untouched timestamps intact. Description and cover survived a save/reopen. |
| Admin | Attendance showed `0`/`—` for four issued and zero checked in. Inactive categories disappeared. A same-day payment filter returned 0 of 3 records. | Reports use the actual issued and checked-in fields. Confirmed registration count is distinct from ticket quantity. Category reactivation and inclusive Indian date bounds work. Both management portals follow all pages. |
| Admission and inventory | A partially used booking could be cancelled with HTTP 200, voiding admitted tickets and reopening occupied seats. | After any check-in, cancellation returns 409. Inventory changes lock the event before reading booking state. Concurrent QR/manual admission and QR/cancellation each produce one success and one conflict. A cancelled event cannot issue a fresh QR or accept an admission. |
| Scanner | Hiding the page immediately after startup could interrupt a pending video `play()` and cause an uncaught browser error. | Tracks stop immediately; pending playback settles before the reader is removed. Permission retry, delayed permission after navigation, switching, explicit stop, page hide and leaving the panel were exercised. |

### Verification environment and limits

- **Database safety:** isolated SQLite and PostgreSQL 18 on private Unix sockets. Fresh DBs used for mutation/browser reruns (`eventify_check`, `eventify_final`, `eventify_release`, `eventify_signoff`); no populated DB reset. Test-only signing values and synthetic users/registrations/tickets. The five existing migrations ran only on newly created, empty local test databases. No Neon connection, account change, database reset, secret rotation, commit, push or deployment in this pass.
- **Backend:** 141 passed, 0 failed, 0 skipped, 1 warning; targeted edge-case pytest selection also passed after fixes. Includes PostgreSQL admission/cancellation race coverage. Ruff check and `ruff format --check` passed (100 files). `pip check` passed. Alembic on fresh DBs: all 5 migrations applied; `current` = `head` = `f1a2b3c4d5e6`; `check` reported no new upgrade operations.
- **Frontend and dependencies:** ESLint, Oxlint and Vite production build passed (2,943 modules, isolated build). `pip-audit -r backend/requirements.txt --progress-spinner off` reported no known vulnerabilities; `npm audit --audit-level=low` reported 0 vulnerabilities.
- **Data and requests:** before browser mutations, read-only SQL/API sanity checks on the isolated fixture found 26 published events, 10 active categories, 8 active venues, 6 test users, 2 confirmed bookings and 4 tickets. Explore showed 26/26 and Today 1/1. Admin cards and attendance counts matched issued/checked-in records (4 issued, 0 checked in). The test attendee had 1 upcoming event, 1 registration, 2 available tickets and 1 favorite. Authenticated overview requests: attendee **1**, organizer **3**, admin **4**, with no repeated endpoint on those loads. Organizer analytics showed no extra per-event registration fetch after load. This measures local behavior, not hosted latency or load capacity.
- **Email:** offline Gmail/587 STARTTLS configuration check passed (`python scripts/test_email.py --check`: provider smtp, port 587, STARTTLS, credentials configured, Eventify sender). Mocked email Playwright passed **32/32** (1440px and 360px). No real email sent. The [earlier approved Gmail result](#email-configuration-verification) is retained. The checked local frontend origin is not HTTPS; production email links need the deployed HTTPS origin.
- **QR:** both [physical camera tests](QR_SCANNER_TESTING.md) remain passed (17 Dec 2026, 00:13:16 IST and 00:25:23 IST, one admission and one duplicate rejection each). Current automated regression used signed test tickets/simulated media only: QR/manual admission and QR/cancellation races produced one success and one conflict with no duplicate check-ins; scanner responsive-axe passed **6/6** with 0 axe violations. Old host lab/socket/port 15173 listener were absent. **Device cleanup unconfirmed:** no Android device was attached for `adb reverse --list`; with the authorized phone connected, remove only `tcp:15173` if still present.
- **Browser/UI automation (isolated same-origin build, Chromium/Playwright):** authenticated Playwright **87/87 passed** (expected only 401 `/api/v1/auth/login`, 400 `/api/v1/auth/change-password`, 409 `/api/v1/events/20/check-in`); responsive-axe **18/18 passed**; scanner responsive-axe **6/6 passed, 0 axe violations**; email Playwright **32/32 passed**; UI interactions **28 axe scans, 0 failures**; light matrix **258 views, 258 axe scans, 0 failures**; dark matrix **258 views, 258 axe scans, 0 failures**; affected-pages script **48 axe scans, 0 violations** (plus earlier focused 50-scan pass during fix). No unexpected console/page/network errors were observed in the final affected-pages pass.
- **Coverage limits:** same-origin loopback build in Chrome only. Real assistive technology, touch-device ergonomics, non-Chromium browsers, public HTTPS, deployed CORS, hosted latency/load, and real payment gateway behavior were not verified. Payments are simulated. Mail is best-effort; rate limits are per process.

## Final release verification — 17 December 2026 (current pass)

This addendum records the latest complete run after the XFF hardening, isolation
harness repair and Python 3.12 alignment. It does not replace the historical
physical-QR or real-Gmail evidence retained below.

- **Python 3.12.16** isolated env (`/tmp/eventify-py312`, system/backend 3.14 env untouched): `compileall -q app tests migrations scripts main.py` PASS; **187 passed, 0 failed, 0 skipped, 1 warning** (Starlette TestClient deprecation). `ruff check .` and `ruff format --check .` clean repository-wide (118 files, target `py312`).
- **Frontend:** ESLint PASS, Oxlint PASS, `npm run build` PASS. `pip-audit`: no known vulnerabilities; `npm audit --omit=dev`: 0 vulnerabilities.
- **Reusable harness:** `python3 scripts/e2e_harness.py --all` (fresh private Unix-socket PostgreSQL, Alembic upgrade/current/check, service-based seed, per-suite DB clone, loopback frontend/API, mocked SMTP, `--no-proxy-headers`). Evidence: `/tmp/opencode/eventify-results-sr7mqe04` plus the interactions rerun `/tmp/opencode/eventify-results-dq7wuzfx`.
- **Browser matrix (all green):** smoke **8/8**; authenticated **87/87** (the 401 login, 400 change-password and 409 duplicate-check-in responses are intentional assertion cases and the "no unexpected HTTP/console/page/network errors" check passes); mocked email **32/32**; responsive **18/18**; scanner **6/6** with 0 axe violations; interactions **28 axe scans, 0 failures**; light **258 views/258 scans, 0 failures**; dark **258/258, 0 failures**; affected **62 views/62 scans, 0 failures**; axe-check **9 scans, 0 violations**; cross-origin security workflows **13/13**.
- **Runtime (loopback, real browser + API):** API medians 3–21 ms (p95 ≤ 61 ms); UI dashboard loads ~0.92–0.94 s median (p95 ≤ 0.95 s), home 247 ms, Explore 127 ms, search 121 ms, details 137 ms, checkout 117 ms, ticket download 134 ms. Duplicate API requests were **0** on all tracked dashboard and booking flows.
- **Security:** 24 rate-limit unit regressions pass, including spoofed/rotating XFF, trusted-proxy right-to-left chain, malformed/scoped/IPv4-mapped addresses, invalid config, 429/expiry/concurrency and Uvicorn proxy-normalization interaction. Browser workflows verified separate origins, CORS, no-store, CSP/X-Frame-Options/Permissions-Policy, inert stored XSS, IDOR denials and untrusted-XFF limiter behavior.
- **Database safety:** no Neon connection, write, migration or reset; no real email, payment, secret rotation, commit, push or deploy. The existing port-8000 uvicorn process was not touched. Historical physical-QR and real-Gmail results remain valid as historical evidence only.

## Earlier audit history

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

Earlier continuation pass: backend **101 passed** (1 warning),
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

## Step 2 — transactional email (2026-12-16): PASS

Gmail accepted one approved test message. The user confirmed receipt in
their Gmail inbox and correct rendering of the purple-and-white Eventify
branding. See [configuration verification](#email-configuration-verification)
and [setup and troubleshooting](EMAIL_SETUP.md).

| Fresh check | Result |
| --- | --- |
| Backend | `pip check`, Ruff lint and format passed; **127 pytest tests passed**, one upstream Starlette `TestClient`/`httpx` deprecation warning. `pip_audit -r requirements.txt`: no known vulnerabilities. |
| Schema | Alembic `current` and `heads`: `f1a2b3c4d5e6`; `check`: no new upgrade operations. No migration applied. |
| Frontend | ESLint, Oxlint and Vite build passed; `npm audit`: 0 vulnerabilities. |
| Playwright | Authenticated regression **72/72**. Dedicated email flows **32/32** on the production preview and **32/32** in development with React StrictMode (1440px and 360px). Verified sign-in redirects for all three roles and event names on the ticket/booking destinations. |
| Data preservation | Read-only Neon check: 26 events, 10 categories, 5 users, both demo organizers inactive. The original ₹599 Winter Light Festival registration remained confirmed with its original issued ticket. |

Pytest disabled the operator's SMTP settings before loading the app. Test
messages used mocked SMTP. Browser tests used isolated Unix-socket PostgreSQL,
synthetic users, disposable signing keys and local link capture. Tests exercised
concurrent reset and payment/cancellation retries, failed commits, queue overflow,
shutdown deadlines, TLS errors, single-recipient isolation and sanitized failures.
The browser test exposed and verified the fix for a second login redirect
discarding the intended **My Tickets** destination.

## Inventory (updated 17 December)

- **Pages:** 16 routed components: Home, Explore, EventDetails, Checkout,
  BookingConfirmation, Login, Register, ForgotPassword, ResetPassword,
  VerifyEmail, AttendeeDashboard, Profile, OrganizerDashboard, AdminDashboard,
  Unauthorized and NotFound.
- **Frontend routes:** 15 explicit paths plus the catch-all in `App.jsx`.
- **API inventory:** the local OpenAPI document lists 57 `/api/v1` paths, including health, with 72 operations (32 GET, 26 POST, 8 PATCH and 6 DELETE). Inventory is not a claim that every operation was exercised in the browser.
- **Database models:** 18 tables (users, categories, venues, events,
  ticket_types, registrations, tickets, waitlist_entries, ticket_checkins,
  organizers, event_images, bookings, booking_items, payments, ticket_scans,
  reviews, favorites, notifications) — `bookings`/`payments`/`ticket_scans`/
  `event_images` are planned-schema tables not used by live flows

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
| Explore: keyword/city/category/date/free-paid/**price range**/sort/reset/URL params/back-forward | Implemented and tested | Server search and ordering, Indian calendar filters and Load More (12 cards at a time); Playwright forced 10-record API pages and checked the full catalogue. |
| Favorites (heart) on cards | Implemented and tested — **account-synced this audit** (was local-only) | `favoritesApi` updates state after success; per-event request guard and backend idempotency tests |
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
| Forgot/reset password | Implemented and tested locally | Generic response for active, inactive and unknown addresses; rate-limited. Purpose-bound 15-minute reset links; row locking and password fingerprints allow one redemption and invalidate older refresh/reset tokens. Network failures show a retry message. |
| Optional email verification / resend | Implemented and tested locally | Authenticated resend issues a new 24-hour link. Earlier valid links remain valid until expiry or password change. Valid repeats are idempotent and preserve the timestamp. Expired, invalid and wrong-purpose links fail. Profile refreshes after confirmation/reload. |
| Welcome + verification on registration | Implemented and tested locally | Two separate post-commit messages. The welcome message has no token. Unverified accounts can sign in and book. See `test_email_features.py` and `e2e/email.spec.mjs`. |

### Booking, payment, tickets
| Feature | Classification | Evidence |
|---|---|---|
| Free registration (instant confirm + tickets) | Implemented and tested | Isolated-DB E2E (seats −2, 2 tickets) |
| Paid booking + demo payment success/failure/cancel | Implemented and tested | pytest (`test_demo_payment.py`) + E2E (₹1198 qty 2, idempotent re-pay) |
| Server pricing, inventory lock, duplicate-submission prevention | Implemented and tested | Row lock + atomic decrement; concurrency test file present |
| Pending-reservation expiry (15 min) releasing seats + waitlist promotion | Implemented and tested — **regression test added this audit** | `expire_stale_pending_registrations` swept on availability/register/list paths |
| Booking confirmation page + **receipt download** | Implemented — **receipt added this audit** (`GET /registrations/{id}/receipt`, clearly labeled simulated, no stored credentials) | Tests: owner 200, stranger 403 |
| Cancellation → seats released, tickets **voided** | Implemented and tested | Blocked after any admission; tested with a partially used booking and a PostgreSQL race |
| QR tickets: unique numbers, HMAC-signed tokens, owner/admin download | Implemented and tested | QR/check-in test suite |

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
**physical laptop and phone scans passed**. See
[QR scanner testing](QR_SCANNER_TESTING.md).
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
- Event cancellation: one message per affected pending/confirmed attendee, including admin status changes and deletion of published events. The event status changes; the message does not claim registrations or seats were individually released.
- Escaped HTML and plain-text alternatives, purple/white branding, validated mailboxes, optional Reply-To, safe headers, event time in IST, venue, free/INR totals and simulated-payment wording. Reset/verification tokens use URL fragments, cleared on page load.
- Safety: delivery failure is caught/logged and **does not roll back** successful booking/registration/event cancellation; tokens/addresses/bodies not logged; reset/verify tokens never returned by API responses.

The user confirmed Gmail inbox delivery and correct branding for the approved test.

## Bugs found & fixed this audit

1. **Explore had no price-range filter and no pagination** — added min/max price (URL params) and Load More (12/page, resets on filter change).
2. **Favorites were device-local only** — synced to account via favorites API with optimistic rollback; dashboard Saved Events reads the account list.
3. **No silent token refresh** — 401s cleared the session despite a valid refresh token; added one-shot refresh-and-retry in the Axios layer and refresh-token persistence in AuthContext.
4. **No password reset** — implemented and tested fingerprint-bound single-use links with local capture.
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
- Explore, Home and management selectors follow API pagination (100 per request).
  A large catalogue will still need a different strategy for client-side
  totals, filtering and page rendering.
- No caching added anywhere near inventory/pricing (correctness first).

### Historical dashboard performance (earlier Neon-backed measurements)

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

- Private settings: Gmail SMTP, 587, STARTTLS on, implicit TLS off, sender
  matches username, display name Eventify, optional Reply-To absent. The
  frontend points to local development. Use a public HTTPS origin for live
  links. `backend/.env` is ignored, untracked and mode `0600`.
- Precedence: `SMTP_FROM_EMAIL` over `EMAIL_FROM_ADDRESS`, `EMAIL_FROM_NAME`
  over `SMTP_FROM_NAME`, `FRONTEND_BASE_URL` over `FRONTEND_URL`.
- Connectivity-only probe: DNS, TCP, greeting, EHLO 250, STARTTLS 220, TLS
  1.3 with certificate and hostname verification, secure EHLO 250, AUTH
  advertised and QUIT 221. Advertising AUTH does not establish authentication.
- **STARTTLS and certificate verification: PASS.** The connection on port
  587 verified the server certificate and hostname.
- **Gmail SMTP authentication: PASS.** After the private App Password update,
  `--check` passed the 16-character format check and `--connect` completed
  Gmail login and NOOP.
- **SMTP message acceptance: PASS.** On 2026-12-16 at 17:57 UTC, Gmail
  accepted exactly one approved **Eventify SMTP test** message to the
  configured sender. No retry was made.
- **Actual inbox delivery: PASS.** The user confirmed receipt in their Gmail inbox.
- **Email branding: PASS.** The user confirmed the purple-and-white Eventify
  branding displayed correctly.
- Post-send health: FastAPI startup and shutdown succeeded. In-process GETs
  to `/api/v1/health` and `/api/health` both returned HTTP 200 `healthy`.
  A read-only database `SELECT 1` succeeded and the transaction was rolled back.

## Accessibility notes

Focus-visible rings defined; icon-only buttons carry `aria-label`s;
forms use `<label>`s; star rating uses native radio semantics; status/alert
regions use `role="status"`/`role="alert"` as appropriate; images have alt
text. Step 4 (2026-12-17) added system dark-theme support, keyboard-operable
account menus, Escape/focus-return handling for mobile navigation/drawers,
keyboard-scrollable overflowing tables, route focus/scroll management, and
fixed booking-confirmation/admin-analytics data display issues found during
UI review. Automated axe-core (Playwright + `@axe-core/playwright`) reported
**0 violations** across the earlier Step 4 43-view matrix (258 scans, 360/768/1440,
light+dark) plus 28 interaction-state scans and the existing 6-width
authenticated responsive axe suite. Full assistive-technology/manual visual QA
(screen reader, touch devices, real browser matrix) remains manual.

## Responsive results

CSS breakpoints at 1920/1440/1024/768/390/360 are covered by the existing
media queries (tables scroll horizontally, grids collapse, mobile nav).
Step 4 verified 43 views at 360/768/1440 (light+dark) with no horizontal
overflow/console page errors, plus layout-only checks at 320/901/1025/1201
(light+dark), and authenticated portal checks at 360/390/768/1024/1440/1920.
Pixel-perfect verification on real devices/browsers remains manual.

## Historical test results (before Steps 2–4)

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

1. **Image file uploads** — needs persistent object storage (S3/R2) configuration; URL images work today.
2. **Multi-worker deployments** need Redis-backed rate limiting (current limiter is per-process by design).
3. **Organizer event-change notifications** beyond cancellation (date/venue edits) — optional enhancement.
4. **Full assistive-technology/manual visual QA** across real browsers/devices (keyboard-only walkthrough, screen reader, touch QA) — automated keyboard/focus/axe checks passed in Step 4 (see `docs/UI_ACCESSIBILITY_AUDIT.md`), but this is not a substitute for real assistive-technology/device testing.
5. `bookings`/`payments`/`ticket_scans`/`event_images` tables remain planned-schema only (registration flow is the system of record — documented, intentional).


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
- The user confirmed physical laptop and phone scans, rescan rejection and camera stop. Automated QR decoding used a simulated stream and uploaded fixtures.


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
   subsequent pooled queries ≈0.8–1.1s). The current Axios timeout is 15 seconds.
4. **Dashboard request fan-out / N+1**: per-registration event-detail calls
   replaced by the consolidated `GET /attendee/dashboard` summary
   (aggregate counts + eager-loaded recents, no N+1); favorites and full
   section lists lazy-load on section open; in-flight GET dedupe in the
   Axios layer coalesces StrictMode/concurrency duplicates; stale-response
   guards (`loadSeq`) and a working Retry button added; statistics come
   from the summary endpoint (real zeros only when the backend confirms).
5. **Async email**: one background worker per process, 200 pending messages,
   15-second SMTP socket timeout and five-second shutdown drain. Full queues
   reject work immediately. In-process mail can be lost on shutdown or crash;
   in-app notifications remain the durable record.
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

## QR camera scanner (Step 3) — 2026-12-17: PASS

- **Real webcam: start/stop PASS.** Chrome opened the Integrated Webcam HD
  on `/dev/video0` at 640 × 480. The 420 × 315 preview and 250 × 250 scan
  area rendered. Stop ended the track, removed the video and released the
  device. `/dev/video1` is metadata only.
- **Laptop physical scan: PASS.** The user confirmed the webcam captured the
  QR token from the phone display. Verification returned valid and explicit
  check-in returned **HTTP 200**. Repeating check-in returned **HTTP 409 Conflict**
  with **Already checked in**. **Recent scans** displayed **Duplicate scan rejected**.
  The isolated database recorded exactly one admission for lab ticket #2 at
  00:13:16 IST on 17 Dec. The camera indicator turned off and the webcam was
  free afterward.
- **Mobile physical scan: PASS.** The user confirmed the phone camera read
  the second ticket from the laptop display, verification and admission
  succeeded, the duplicate was rejected and the camera was stopped. The
  isolated database recorded one QR admission for lab ticket #1 at 00:25:23
  IST on 17 Dec. Across both hardware tests there were exactly two QR
  admissions, one per ticket. See the [test record](QR_SCANNER_TESTING.md).
- **Isolated tests:** PostgreSQL 18 with a private Unix socket, separate
  organizers/attendees and published events for hardware and automation,
  `EMAIL_PROVIDER=none`. No Neon writes or migration changes. A signed
  video fixture triggered capture and automatic stop. Verification was
  read-only. Explicit admission returned 200; rescan reported used and
  another admission returned 409. A concurrent check-in test produced
  one admission and one duplicate rejection for a single ticket.
- **Bugs fixed:** a hidden reader produced a 0 × 0 video/canvas despite a
  live stream. The scanner now measures the visible reader, sizes the crop
  to the device and releases late permission results after navigation.
  Mobile navigation no longer sits behind the overlay. Upload works from
  the keyboard and identifies its source correctly. Scan-history contrast
  was corrected. Only **Yes, check in** submits a QR admission. Only an
  actual duplicate is labeled as such, and manual admission now rejects
  cancelled events just like QR admission.
- **Fresh checks:** 9 targeted backend tests passed (one upstream warning),
  including noncanonical HMAC encoding, cancelled events and time windows.
  Playwright exercised permissions, camera switching and cleanup, invalid
  files/tokens, confirmation and manual fallback. Scanner layout and streaming
  passed at 6/6 widths (360–1920 px), with zero axe violations on the tested
  views. The test now fails if the scanner cannot be opened. Ruff, ESLint,
  Oxlint and the isolated production build passed.

## Step 4 — Final UI and accessibility verification (2026-12-17): PASS

Scope: customer/public, attendee, organizer, and admin pages on an isolated local production build (disposable PostgreSQL private socket cluster, no Neon changes). Physical QR and real SMTP tests were not repeated.

| Check | Result |
| --- | --- |
| Frontend ESLint (`npm run lint`) | PASS |
| Frontend Oxlint (`npm run lint:ox`) | PASS |
| Frontend production build (`npm run build`) | PASS (2943 modules) |
| Backend Ruff (`check` + `format --check`) | PASS (100 files) |
| Backend pytest (isolated DBs, `EMAIL_PROVIDER=none`) | **141 passed, 0 failed, 0 skipped, 1 warning** |
| `authenticated.spec.mjs` (authenticated flows/regressions) | **87/87 passed** (expected 401 login / 400 change-password / 409 check-in only) |
| `responsive-axe.mjs` (attendee/organizer/admin, 360/390/768/1024/1440/1920) | **18/18 passed**, axe 0 serious/critical |
| `responsive-axe.mjs --scanner` (360/390/768/1024/1440/1920) | **6/6 passed**, 0 axe violations |
| `email.spec.mjs` (mocked email flows) | **32/32 passed** |
| `ui-accessibility.mjs --interactions` | **28 axe scans, 0 failures** |
| `ui-accessibility.mjs` light matrix (43 views × 360/768/1440) | **258 views, 258 axe scans, 0 failures** |
| `ui-accessibility.mjs` dark matrix (43 views × 360/768/1440) | **258 views, 258 axe scans, 0 failures** |
| Affected-pages focused Playwright (organizer tickets/outage, event details, checkout; light+dark × 360/390/768/1024/1440/1920) | **50 axe scans, 0 violations**; no unexpected page/console/request failures |

Fixes confirmed by this pass:
- Session logout captures token before local storage clear; stale logout cannot clear next session.
- Dashboard counts use actual DB-backed aggregates/API totals; no extra organizer analytics per-event registration fetch after load.
- Public catalogue pagination/date/cover logic fixed (Explore 26/26, Today 1/1, real featured/category data).
- Post-admission cancellation/inventory races return conflict and preserve audit rows/seats.
- QR/manual admission rejects inactive/cancelled/non-owned contexts; used/void tickets cannot download QR.
- Scanner cleanup ends tracks before DOM removal and tolerates pending `play()` interruption.

Automated checks passed, but this is not full manual assistive-technology or real-device browser certification. Full details: `docs/UI_ACCESSIBILITY_AUDIT.md`.
