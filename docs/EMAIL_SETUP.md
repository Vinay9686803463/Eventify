# Eventify email setup

`EMAIL_PROVIDER=none` is the default. It skips delivery while preserving registration,
login, booking, tickets, cancellations and in-app notifications. A real password
reset requires access to a delivered link. Verification is optional.

## Gmail SMTP

1. Sign in to the intended sending account, enable [2-Step Verification](https://myaccount.google.com/security)
   and create an [App Password](https://myaccount.google.com/apppasswords) named
   **Eventify**. A managed account may disallow App Passwords. Use a permitted
   sender or ask the account administrator in that case.
2. Edit only the mail keys in the private `backend/.env` or backend secret store.
   Set `SMTP_USERNAME` and `SMTP_FROM_EMAIL` to the same full Gmail or Workspace
   address. Replace the illustrative addresses below. Put the generated
   16-character App Password in `SMTP_PASSWORD`. Spaces between groups are
   removed for Gmail. Never use the normal account password, paste credentials in
   chat, commit them or put them in `VITE_*` variables.

   ```dotenv
   EMAIL_PROVIDER=smtp
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USE_TLS=true
   SMTP_USE_SSL=false
   SMTP_USERNAME=sender@example.com
   SMTP_PASSWORD=
   SMTP_FROM_EMAIL=sender@example.com
   EMAIL_FROM_NAME=Eventify
   FRONTEND_URL=http://localhost:5173
   ```

3. Set the frontend origin to the actual browser-facing site. Loopback links
   only work on a device running that frontend. Use `https://` for any other
   host; use an origin without path, user info, query or fragment. Restart the
   backend after changes. A running SMTP-enabled app can send on real user
   actions; use the isolated stack below for development and automated checks.

### Configuration precedence

Process environment variables override `backend/.env` for the same key. When
different aliases are present, the first nonempty value below wins:

| Purpose | First | Fallback |
| --- | --- | --- |
| Email links and primary CORS origin | `FRONTEND_BASE_URL` | `FRONTEND_URL` (default `http://localhost:5173`) |
| Sender address | `SMTP_FROM_EMAIL` | `EMAIL_FROM_ADDRESS` |
| Display name | `EMAIL_FROM_NAME` | `SMTP_FROM_NAME`, then `Eventify` |
| Reply address | `EMAIL_REPLY_TO` | Omitted; clients use From |

`CORS_ORIGINS` adds browser origins; it does not choose the address in email links.
`SMTP_USE_SSL=true` selects implicit TLS and takes precedence over STARTTLS. For
Gmail on 465 set `SMTP_USE_SSL=true` and `SMTP_USE_TLS=false`. Otherwise use
STARTTLS on 587. Both paths verify the server certificate and hostname using
the system trust store. Plaintext SMTP is refused. Other encrypted relays may
omit **both** login fields if the relay explicitly supports it. Use only an
authorized sender identity.

## Diagnostics

From `backend/` with the virtual environment active:

```bash
python scripts/test_email.py --check
python scripts/test_email.py --connect
```

- `--check` is offline. It checks the effective provider, port, encryption,
  address fields and credential shape without printing values. It cannot
  establish that an App Password was issued by Google.
- `--connect` requires valid configuration. It checks DNS, TCP, SMTP greeting,
  verified TLS, login when configured, and NOOP, then closes the connection.
  It does not submit a message.
- Only after explicit permission to send **one** test to a specific authorized
  mailbox, run `python scripts/test_email.py --send --to "$APPROVED_RECIPIENT"`
  once. Supply one mailbox without a display name or list. The command uses
  the same templates and transport as the worker, synchronously, with no
  automatic resend. If the final SMTP reply is lost, acceptance is uncertain;
  check with the recipient before considering another test.
- A positive SMTP reply means the relay accepted the message. Ask the recipient
  to check inbox, spam and other tabs, and confirm the Eventify sender name,
  subject, purple-and-white layout, readable text and button destination.
  Record receipt separately from acceptance.

### Step 2: PASS — Gmail test on 2026-12-16 at 17:57 UTC

`--check` passed: the configured sender matched the login and the new App
Password passed the 16-character format check. `--connect` passed DNS, TCP,
the SMTP greeting, STARTTLS on port 587 with certificate and hostname
verification, Gmail authentication and NOOP.

| Check | Result |
| --- | --- |
| Gmail SMTP authentication | PASS |
| STARTTLS and certificate verification | PASS — certificate and hostname verified |
| SMTP message acceptance | PASS — Gmail accepted one approved **Eventify SMTP test** message |
| Actual inbox delivery | PASS — the user confirmed receipt in their Gmail inbox |
| Email branding | PASS — the user confirmed that the purple-and-white branding displayed correctly |

The one-message approval has been used. Another send requires fresh approval.

### Final verification — 17 December 2026

- **Offline configuration: PASS.** `python scripts/test_email.py --check` reported Gmail, port 587, STARTTLS, credentials configured and Eventify sender. The private file was ignored by Git and mode `0600`. No real SMTP connection or message was needed for this review. The inbox and branding result above is the earlier approved delivery.
- **Local regression: PASS.** The full suite included 12 tests in `test_email_features.py` and 15 in `test_email_transport.py`. Mock transport and isolated booking tests covered welcome and verification, password reset, paid confirmation, booking and event cancellation, recipient isolation, HTML/plain text, TLS failures, queue saturation, sanitized errors and failed commits. PostgreSQL races checked single reset redemption and one message per payment/cancellation transition.
- **Playwright: 32/32** on the isolated production preview (16 at 1440 px and 16 at 360 px). Links went to private local capture. Checks included resend, verification after reload, generic recovery responses, fragment removal, invalid/used links, old refresh-token rejection, recovery from errors and the sign-in destination.
- **Release configuration:** the checked development frontend origin is **not HTTPS**. Set the effective `FRONTEND_BASE_URL` or `FRONTEND_URL` to the actual public HTTPS frontend origin for production links. The local run does not establish the deployed host's SMTP connectivity.

**Troubleshooting:** Check host/port, DNS, firewall and outbound SMTP policy for
timeouts or disconnects. A disconnect alone does not identify an authentication
error. For certificate errors check the hostname, clock and CA trust; never
disable verification. For login rejection check the full username, 2-Step
Verification, revoked App Passwords and provider policy. A Google account
password change can revoke App Passwords. For rejected messages check sender
authorization, quotas and recipient validity. For missing mail after acceptance
check spam filtering, bounces and the provider's delivery records. For custom
domains check SPF, DKIM and DMARC alignment with the relay.

## Delivery and account behavior

- Registration commits before requesting separate welcome and verification
  messages. The welcome link carries no token. Verification expires after 24
  hours. A valid repeat preserves the original `email_verified_at`. Resend
  creates a fresh link; earlier unexpired links are not individually revoked.
  An unavailable queue/provider returns 503 for authenticated resend.
- Forgot-password responses are the same for active, inactive and unknown
  addresses. Reset links expire in 15 minutes. Tokens are signed, purpose-bound
  and tied to the current password hash. A row lock serializes redemption.
  A password change invalidates existing reset, verification and refresh tokens;
  already issued access tokens may remain valid until expiry. Auth requests
  are rate-limited by route and client IP per process (default 10/minute).
- Links use `/reset-password#token=…` and `/verify-email#token=…`. The browser
  strips the token from the history entry and submits it in a POST body. If
  the page is reloaded, reopen the original email link. Avoid logging request
  bodies or enabling SMTP debug output.
- Free registrations confirm immediately. Pending paid reservations receive
  confirmation only after successful demo payment. No real money moves.
  Booking cancellations release seats. Event cancellation notifies each
  affected pending/confirmed attendee individually and changes the event
  status; it does not promise a per-registration cancellation or refund.
- Per API process there is one lazy worker, at most 200 pending messages,
  a 15-second SMTP socket timeout and a five-second shutdown drain. Socket
  timeout is per operation, not an overall delivery deadline. Full queues reject
  work immediately. Mail can be lost after a crash, restart, shutdown timeout
  or relay failure. There is no durable mail store or automatic retry. Delivery
  failures never undo a successful booking or event cancellation.

## Isolated browser test

Use separate loopback ports and a private **disposable** PostgreSQL cluster
with Unix sockets only. Run the following setup once from the repository root,
with PostgreSQL utilities on `PATH`, an activated backend virtual environment,
frontend dependencies and Playwright Chromium installed. Use the same exported
values in the API, frontend and test terminals.

```bash
export E2E_PG_SOCKET="$(mktemp -d)"
export E2E_PG_PORT=55487
export E2E_MAIL_DIR="$E2E_PG_SOCKET/links"
export E2E_BASE_URL=http://127.0.0.1:15162
export E2E_API_URL=http://127.0.0.1:18062/api/v1
initdb -D "$E2E_PG_SOCKET/data" -U postgres --auth-local=trust --auth-host=reject
pg_ctl -D "$E2E_PG_SOCKET/data" -o "-k $E2E_PG_SOCKET -p $E2E_PG_PORT -h ''" -l "$E2E_PG_SOCKET/pg.log" start
createdb -h "$E2E_PG_SOCKET" -p "$E2E_PG_PORT" -U postgres eventify_email_test
```

1. In `backend/`: `python -m tests.email_preview`. This checks the socket,
   database name and disabled TCP listener, creates test tables, generates
   disposable signing keys and replaces SMTP with private link capture.
   `E2E_MAIL_DIR` must be a new directory outside the repository.
2. In `frontend/`: `VITE_API_BASE_URL="$E2E_API_URL" npm run dev -- --host 127.0.0.1 --port 15162 --strictPort`.
3. In another `frontend/` terminal: `node e2e/email.spec.mjs`. Optionally set
   `E2E_CHROMIUM_PATH` to a local Chromium executable. The script checks the
   test API identity before registering synthetic accounts. It removes captured
   links on exit. No real mail service or Neon account is required.
4. Stop the two test servers. Stop only this database with
   `pg_ctl -D "$E2E_PG_SOCKET/data" stop`, then discard its private temporary directory.

## Current mocked-email result (17 December 2026 final pass)

The reusable harness now starts the preview API itself (`--suite email`): it
creates `eventify_email_test` as a template clone of the seeded private DB,
sets `E2E_MAIL_DIR` to a fresh private directory, waits for `/health/ready`,
captures reset links locally and never uses Gmail credentials. Result:
**Email checks passed: 32/32** (desktop and mobile, reset link in fragment,
single-use, stale refresh rejection, password restore and booking destination,
no browser exceptions or overflow). The historical real-Gmail verification is
retained in `docs/WEBSITE_AUDIT.md`; no real email was sent in this pass.
