# Eventify — UI and Accessibility Audit (Step 4)

**Date:** 2026-12-17  
**Scope:** Customer/public, attendee, organizer, and admin pages.  
**Method:** source inspection, isolated local production build, Playwright browser checks, axe-core, ESLint/Oxlint, backend pytest, and focused browser regressions. No Neon data was changed. No real SMTP was sent. No physical QR/camera scan was repeated.

## Result

**PASS** for the automated Step 4 UI/accessibility checks completed in this environment.

**Step 5 rerun (17 December 2026, same local harness):** `scripts/e2e_harness.py --all`
completed with ui-light **258 views / 258 axe scans / 0 failures**, ui-dark
**258 views / 258 axe scans / 0 failures**, affected **62 views / 62 axe scans /
0 failures**, dedicated axe suite **9 scans / 0 violations**, responsive PASS,
scanner PASS, and interactions PASS (**28 axe scans, 0 failures**) after fixing
an interactions-suite race (it waited for the filtered result count/title before
asserting the "today" cards). The earlier CSP/font-console failure from the
pre-fix matrix runs was not reproduced in this rerun.

Manual limits remain: real screen-reader UX (NVDA/VoiceOver/TalkBack), touch-device ergonomics, non-Chromium/browser-matrix QA, and public deployed HTTPS/browser behavior were not verified here.

## Environment

- Frontend: Vite production build served by the FastAPI app on an.
- Database: disposable PostgreSQL 18 private Unix-socket cluster. Final browser/signoff DB: `eventify_signoff` (earlier isolated runs also used `eventify_check`, `eventify_final`, `eventify_release`). No Neon connection.
- Browser: system Google Chrome via Playwright (`/usr/bin/google-chrome`, `chromiumSandbox: true`).
- Test data: synthetic users/events/bookings/favorites/notifications/tickets created only in isolated local databases.

## Checks Run

| Check | Result |
| --- | --- |
| `npm run lint` (frontend) | PASS |
| `npm run lint:ox` (frontend) | PASS |
| `npm run build` | PASS (2943 modules) |
| `python -m ruff check backend` | PASS |
| `python -m ruff format --check backend` | PASS (100 files already formatted) |
| `pytest` (backend, isolated DBs, `EMAIL_PROVIDER=none`) | PASS — 141 passed, 0 failed, 0 skipped, 1 warning |
| `frontend/e2e/authenticated.spec.mjs` (isolated production build) | PASS — 87/87 (expected 401 login / 400 change-password / 409 check-in responses observed) |
| `frontend/e2e/responsive-axe.mjs` (attendee/organizer/admin at 360/390/768/1024/1440/1920) | PASS — 18/18, axe 0 serious/critical |
| `frontend/e2e/responsive-axe.mjs --scanner` (scanner at 360/390/768/1024/1440/1920) | PASS — 6/6, 0 axe violations |
| `frontend/e2e/email.spec.mjs` (mocked email flows) | PASS — 32/32 |
| `frontend/e2e/ui-accessibility.mjs --interactions` (keyboard/focus/states/data flows) | PASS — 28 axe scans, 0 failures |
| `frontend/e2e/ui-accessibility.mjs` light run (43 views × 360/768/1440) | PASS — 258 views, 258 axe scans, 0 failures |
| `frontend/e2e/ui-accessibility.mjs` dark run (43 views × 360/768/1440) | PASS — 258 views, 258 axe scans, 0 failures |
| Affected-pages Playwright check (organizer tickets/outage, event details, checkout; light+dark × 360/390/768/1024/1440/1920) | PASS — 50 axe scans, 0 violations; no page errors/unexpected console errors/unexpected failed requests |

The existing backend warning is unchanged: `StarletteDeprecationWarning` from FastAPI/Starlette `TestClient`'s httpx integration.

## Coverage

### Customer/public pages
- `/`, `/explore` (default, empty result, error+retry state), `/event/:id`, `/event/invalid`
- `/login` (default + validation error), `/register` (default + validation error), `/forgot-password`, `/reset-password?token=invalid`, `/verify-email?token=invalid`
- `/checkout` (missing-selection error state), `/booking-confirmation/:id` (confirmed booking), `/payment-status/:id` (paid/failed), `/about`, `/contact`, `/faq`, `/privacy`, `/terms`, `/refund-policy`, 404

### Attendee pages
- Dashboard overview, bookings, tickets, saved, notifications, settings
- Profile
- Checkout (real event), booking confirmation, payment status, event details with ticket selection

### Organizer pages
- Overview, events, registrations, tickets, scanner, analytics, profile, settings, create event

### Admin pages
- Overview, users, organizers, events, bookings, tickets, categories, venues, payments, reports, analytics, settings

## Responsive / Theme / Layout

- Viewports checked by the Step 4 matrix: 360, 768, 1440 (axe + layout) and 320, 901, 1025, 1201 (layout) in light and dark.
- Existing responsive suite also checked 360, 390, 768, 1024, 1440, 1920 for attendee/organizer/admin authenticated pages with no horizontal overflow.
- Dark mode follows `prefers-color-scheme: dark` and keeps the existing Eventify purple brand.
- No horizontal page overflow was detected in the automated matrix. Fixed-width controls (notably checkout quantity controls) were made responsive.
- Footer, auth cards, filters, dashboard tables, and booking/checkout cards were checked at narrow widths.

## Keyboard / Focus / Semantics

- Skip link is keyboard reachable and moves focus to `main`.
- Mobile public menu opens/closes by keyboard; Escape returns focus to the toggle and closes the menu.
- Mobile dashboard drawer traps focus, closes on Escape, restores focus to the menu trigger, and hides background content from interaction while open.
- Account menus support Enter/Space/Arrow keys/Escape and return focus to the trigger.
- Native radio inputs are used for event review ratings (arrow-key adjustable, labeled).
- Icon-only controls have accessible names (theme/logo/menu/quantity/remove/close/password visibility where present).
- Table wrappers become keyboard-focusable only when content overflows (`tabIndex=0`, labeled region).
- Route changes move focus to the page/dashboard main region and reset scroll position.

## States Verified

| State | Evidence |
| --- | --- |
| Loading | Dashboard/ticket loading status observed (`Loading My Tickets…`) during delayed response. |
| Empty | Explore empty-result state (`No events match your filters`), admin user-search empty state, dashboard empty states rendered by seeded/filtered views. |
| Success | Login/register validation pass paths, booking confirmation, payment success, profile save, admin authorization check, review/rating controls, saved-event toggle. |
| Error/retry | Login validation errors, Explore request failure + Retry recovery, dashboard ticket-list failure + Retry recovery, checkout missing-selection error, invalid reset/verify token states, organizer registrations load error state. |
| Disabled/not-applicable | Disabled demo-payment actions, void ticket download disabled, sold-out/unavailable ticket controls. |

## Fixes Applied During Step 4

- Added system dark-theme styling and dark-scheme form control support while preserving brand colors.
- Fixed mobile overflow/wrapping issues (checkout quantity controls, footer/grid/content wrapping, dashboard spacing).
- Made dashboard navigation work as real sections/routes (`?section=`) and added route-change focus/scroll handling.
- Improved keyboard accessibility: skip-link target focus, mobile menu Escape/focus return, dashboard drawer dialog/focus trapping, account-menu keyboard behavior, focus-visible rings, keyboard-scrollable overflowing tables.
- Fixed attendee booking confirmation/detail data: registration detail now includes event summary fields; checkout/confirmation use event date/location instead of “Date/Location to be announced”.
- Fixed attendee dashboard data rendering: tickets show event titles from ticket payload, recent registrations keep venue/date metadata, payment history shows event title.
- Fixed admin analytics initial load: demo payment summary loads for analytics (not only Payments section) and chart colors use theme-aware tokens.
- Fixed organizer QR image-upload reliability for dense ticket PNGs by retrying decode with a resampled canvas; kept camera/manual flows unchanged.
- Improved accessible status/error semantics (`EmptyState`/`ErrorState` roles, alert/status usage, polite loading statuses).

## Automated Accessibility Result

- axe-core reported **0 violations** across the Step 4 43-view matrix (258 scans, light+dark, 360/768/1440) and 18 additional interaction-state scans.
- The existing responsive axe suite reported **0 serious/critical violations** for attendee/organizer/admin authenticated pages.

## Remaining Manual / External Checks

- Screen-reader UX (NVDA/VoiceOver/TalkBack), touch-device ergonomics, and browser-specific QA (Safari/iOS/Android/Firefox) were not run in this Linux/Playwright environment.
- Real camera QR scan and real SMTP delivery were intentionally not repeated (already passed in prior steps).
- Neon production data was not modified; validation used isolated local databases.

## Current harness results (17 December 2026 final pass)

The reusable harness (`python3 scripts/e2e_harness.py --all`, separate DB clone
per suite) reproduced all automated accessibility checks against a production
build on separate loopback frontend/API origins:

| Suite | Current result |
| --- | --- |
| Light theme (`ui-light`) | 258 views, **258 axe scans, 0 failures** |
| Dark theme (`ui-dark`) | 258 views, **258 axe scans, 0 failures** |
| Affected pages (`affected`) | 62 views, **62 axe scans, 0 failures** |
| Interactions (`interactions`) | **28 axe scans, 0 failures** (keyboard/navigation/state in light and dark) |
| axe-check | **9 scans, 0 serious/critical violations** |
| Responsive + scanner | 18/18 and 6/6 checks, 0 axe violations |

The earlier interaction-state run hit a client-side date-filter render race; the
spec now waits for the exact expected result count and the first expected card
before asserting. Physical QR and real-Gmail evidence are unchanged historical
results. No screen-reader or non-Chromium verification was performed.
