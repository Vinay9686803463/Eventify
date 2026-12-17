# Eventify Performance Audit (fresh verification)

## Step 5 local verification addendum (17 December 2026)

This addendum supplements (does not replace) the earlier Neon-backed
measurements below. The Step 5 run used the disposable local harness
(`scripts/e2e_harness.py`, private Unix-socket PostgreSQL clone per suite,
separate frontend/API loopback origins, no Neon).

- **API coverage / correctness:** 187 pytest tests passed with 76/76 OpenAPI
  operations returning a 2xx during coverage.
- **N+1 review fix (real PostgreSQL regression):** 30 reviews required 32
  SELECTs before eager-loading author names and 2 SELECTs after. Over 20
  samples the review endpoint median improved 44.46ms → 12.32ms (p95 65.25ms →
  16.48ms).
- **Representative local API medians (20 samples, earlier Step 5 baseline):**
  health 2.91ms, catalogue 10.21ms, search 7.14ms, detail 4.67ms, availability
  9.47ms, attendee dashboard API 20.49ms, organizer dashboard API 16.27ms,
  reserve 23.25ms, checkout 17.65ms, check-in 13.22ms.
- **UI medians (5 samples, baseline):** attendee 1388.83ms, organizer 1307.44ms,
  admin 1127.20ms; dashboard request counts 1/3/4 respectively.
- **Final `--all` performance suite:** completed successfully (see private
  `/tmp/opencode/eventify-results-sr7mqe04/performance.log` for the raw local
  run). Values are local-loopback measurements, not production-host latency.
- **Historical Neon numbers below remain historical evidence**; do not treat them
  as the final Step 5 production measurement.

## Confirmed root causes (fixed in source)
1. **Neon pooled-endpoint startup parameter rejection** — `options=-c statement_timeout=15000` in the startup packet was rejected by Neon pooler (`unsupported startup parameter`), failing new connections => 500s / dashboard failure. Fixed by applying `SET LOCAL statement_timeout='15000ms'` per transaction (`begin` event), not at startup.
2. **IPv6-first DNS on an IPv4-only route** — libpq tried unreachable AAAA records and stalled to connect timeout. Fixed by resolving an IPv4 `hostaddr` at **connect time** (`do_connect`) while keeping `host=<hostname>` for TLS/SNI/cert verification. Resolution is per-connection (not pinned at import) so DNS/endpoint changes are picked up; on resolution failure the driver falls back to normal DNS.
3. **Frontend dashboard fan-out / fragile aggregation** — per-registration detail N+1 and multi-endpoint fan-out; fixed with consolidated `GET /api/v1/attendee/dashboard` (aggregate counts + eager-loaded recents), lazy section loads, in-flight GET dedupe, single-flight refresh, stale-response guards, and "—"/error states (no fabricated zeros).

## Live Neon-backed API timings (fresh, main backend :8000, after reload)
| Endpoint | cold (s) | warm (s) | status | size |
|---|---:|---:|---:|---:|
| `/api/health` | 0.02 | - | 200 | - |
| `/api/v1/categories` | 3.70* | 1.29 | 200 | 2041B |
| `/api/v1/events?page_size=4` | 1.65 | 2.31/0.8-1.9 observed | 200 | 4069B |
| `/api/v1/auth/me` (auth) | 0.41 | 0.81 | 200 | 214B |
| `/api/v1/attendee/dashboard` (auth, user with 1 booking) | 2.59 | 1.80 | 200 | 1468B |
| `/api/v1/registrations/me` | 0.72 | 0.72 | 200 | 2B |
| `/api/v1/tickets/me` | 0.72 | 0.92 | 200 | 2B |
| `/api/v1/favorites/me` | 0.88 | 0.78 | 200 | 2B |
| `/api/v1/notifications/me` | 0.94 | 0.94 | 200 | 2B |

\*first hit after backend restart includes connection establishment / Neon wake; warm pooled requests ~0.7–1.9s. No 500s, no 15s cancellations observed.

## Browser page measurement (fresh, Playwright, localhost:5173 dev server, attendee dashboard)
| Metric | Original symptom (dev) | Fresh dev-server (measured) |
|---|---:|---:|
| Total requests | 77 | 54 |
| API (XHR/fetch) requests | multiple (fan-out incl. repeated /me + events) | **1** (`GET /attendee/dashboard`) |
| Failed requests | multiple / cancelled | **0** |
| Cancelled (~15s) | multiple | **0** |
| Duplicate API requests | yes | **0** |
| Transfer size | 11.4 MB | 11.36 MB *(Vite dev unbundled JS modules; not prod-equivalent)* |
| JS transfer | (n/a) | 11.33 MB *(dev unbundled)* |
| Useful-content time (dashboard response) | failed / ~15s+ | **~2.72s** |
| Total load (measured window) | 16.21s | **~4.72s** |

Production build (Vite): main index `~446.7kB` (gzip `~134.8kB`), dashboards/Recharts/QR lazy-loaded chunks. A same-origin production-preview browser network capture was **not** completed because preview port CORS is restricted to :5173 (occupied) and config was not changed; prod asset sizes are from build output.

## Dashboard correctness (live Neon, read-only)
- User 2 (owns preserved Winter Light Festival booking): `upcoming_events=1, registrations=1, tickets=1, saved_events=0, unread_notifications=0` — matches preserved Neon records (1 confirmed registration, 1 issued ticket). 
- User 1 (no bookings): dashboard loads 200 with no error banner; stats are zeros confirmed by API (correct for that user). No cross-account leakage.

## Reliability notes
- DB: `pool_pre_ping`, recycle 300s, bounded pool, connect timeout, per-tx statement timeout, per-connect IPv4 resolution with TLS hostname preserved, `engine.dispose()` on shutdown.
- Email: one background worker per process, 200 pending messages, 15s SMTP socket timeout, 5s shutdown drain. Full queues reject immediately. Mail is best-effort; in-app notifications are durable.
- Remaining: Neon cold-start after suspend (seconds) and region RTT; physical-camera QR manual test; screen-reader (non-axe) QA; SMTP real-delivery test requires private creds.
