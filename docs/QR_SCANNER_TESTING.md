# QR Scanner Testing

## Step 3 — 2026-12-17: PASS

The user confirmed both physical scans: the laptop read the phone display
and the phone read the laptop display. Each ticket verified as valid, was
explicitly checked in and was rejected on a second attempt. A read-only
check of the isolated PostgreSQL database found **two tickets, two QR
admissions, exactly one per ticket**. Both display PNGs are now used.

| Check | Evidence |
| --- | --- |
| Laptop device | **PASS** — V4L2 opened `/dev/video0` with video capture and streaming support. `/dev/video1` is the metadata node. |
| Real camera start and stop | **PASS** — sandboxed Chrome, camera permission scoped to the isolated loopback origin. The integrated device produced live 640 × 480 video, a 420 × 315 preview and a 250 × 250 scan area. **Stop Camera** ended the track, removed the video and released the device. No webcam footage was saved. |
| Signed ticket PNGs | **PASS** — before the hardware test, both display PNGs decoded through the image upload control and verified as valid and unused on a confirmed booking. Verification did not admit anyone. |
| QR detection and admission from simulated video | **PASS** — Chrome decoded an isolated signed ticket from a video fixture. Capture stopped the stream. Verification and cancelling the prompt made no admission. Explicit confirmation succeeded (200); a second scan verified as used and another confirmed attempt returned 409. |
| Laptop scanning a phone display | **PASS** — the webcam captured the QR token, verification returned valid and confirmed check-in returned **HTTP 200**. Isolated PostgreSQL recorded exactly one admission for ticket #2 at 00:13:16 IST on 17 Dec 2026. The camera indicator turned off and the webcam was free afterward. |
| Laptop duplicate check-in | **PASS** — repeating check-in returned **HTTP 409 Conflict** with **Already checked in**. **Recent scans** displayed **Duplicate scan rejected**. |
| Phone scanning a laptop display | **PASS** — the user confirmed physical QR detection, valid verification, admission, duplicate rejection and camera stop. PostgreSQL recorded one QR admission for lab ticket #1 at 00:25:23 IST on 17 Dec 2026. |

### Final regression and cleanup — 17 December 2026

The two physical results above are retained. The follow-up used test-only signed tickets and simulated media. No fresh hardware scan was requested.

- **Backend:** 6 QR/check-in cases plus two PostgreSQL admission races in the full pytest run. A different organizer cannot verify, scan or manually admit another organizer's ticket. Cancelled events reject new QR downloads, verification and both admission methods. An invalid signature, mismatched event or closed admission window cannot create an attendance row.
- **Inventory:** QR versus manual admission yields one success and one conflict. QR versus booking cancellation also allows only one transition. Once any guest on a booking enters, cancelling the whole booking returns 409, preserving the audit row and occupied seats. Attendance counts confirmed registrations separately from non-void tickets.
- **Camera:** `responsive-axe.mjs --scanner` exercised rear → front → rear requests, prior-track release, nonzero preview/canvas and explicit stop at all six widths. At 360 px it also exercised page hide and leaving the scanner. An immediate page hide previously interrupted the library's pending `play()`; cleanup now ends the tracks before detaching the starting video. All six streaming views and the idle scan had zero axe violations. A simulated device verifies the requested mode, not a second physical lens.
- **Host cleanup: PASS.** The old physical lab directory, database socket, process and listener on port 15173 were absent. No ADB daemon remained on the host.
- **Device-side cleanup: unconfirmed.** `adb reverse --list` returned `no devices/emulators found`. With the same authorized phone connected, check `adb reverse --list`; if the test mapping remains, remove only `tcp:15173` using `adb reverse --remove tcp:15173` and confirm it is absent. This is separate from the successful admissions.

## Architecture

The QR scanner lives in `QrScannerPanel` inside `frontend/src/pages/organizer/OrganizerDashboardPage.jsx`.
It uses the `html5-qrcode` library and talks to the backend through `attendanceApi` in `frontend/src/api/client.js`.

Flow:

1. Organizer selects an event.
2. Organizer starts the camera or uploads a QR image.
3. `html5-qrcode` decodes a QR token.
4. The token is placed in the QR token field.
5. Organizer clicks **Verify ticket**. The backend checks the HMAC signature and event ownership.
6. Organizer clicks **Check in ticket**, then **Yes, check in**. The backend enforces the event and time window, locks the ticket and records attendance.

Manual check-in by ticket ID is also available.

## Camera setup

- Camera access needs a secure context: trusted HTTPS or loopback (`http://localhost` or `http://127.0.0.1`).
- Browser and OS camera permissions must be granted.
- Only one application should use the camera at a time.

### Isolated physical test

The local lab used a disposable PostgreSQL 18 cluster on a private Unix
socket with TCP listening disabled, `EMAIL_PROVIDER=none`, isolated signing
keys and dedicated organizer/attendee pairs. The SPA and API shared a single
loopback origin. A separate organizer owned the automated test event.
The normal publishing, free registration and ticket download endpoints issued
the tickets. No shared database, production credentials or migrations are needed.

### Laptop camera procedure (completed)

1. Use the private organizer login supplied for the lab. Open **Organizer → QR
   Scanner → Camera Lab — Physical Scan**. The original lab's check-in window
   was **16 Dec 2026 22:00 through 19 Dec 2026 03:00 IST**. For a new run,
   use fresh isolated tickets within the event's permitted window.
2. Transfer the first unused test PNG privately to the phone. Show it full-screen
   with the white margin intact. Choose **Start Camera**, allow camera access,
   center the whole code and vary the distance until it is sharp.
3. Expect **QR code detected**, automatic camera stop and a captured token.
   Select **Verify ticket** and expect **Ticket is valid**. Do not paste a
   token or upload a file as evidence of an optical scan.
4. Select **Check in ticket → Yes, check in**. Expect **Check-in successful**.
   Start again and scan the **same** code. Verification should say **Ticket
   already used**. Confirm a second attempt on this test ticket to verify
   **Already checked in** (HTTP 409). Only one attendance row should exist.
5. Move the QR out of frame. Start again, then press **Stop Camera**. Check
   that the preview disappears and the camera indicator turns off.

### Physical phone as the scanner

Display a separate unused QR on the laptop with the white margin visible.
In the completed run the phone scanned `laptop-display.png` (ticket #1) and
the laptop scanned `mobile-display.png` (ticket #2). For a fresh Android
run, connect the phone by USB, authorize debugging on the trusted laptop
and run this command if the isolated site is listening on port 15173:

```sh
adb reverse --no-rebind tcp:15173 tcp:15173
```

1. In Chrome on the phone, open `http://127.0.0.1:15173/organizer`. Sign in
   with the lab organizer and choose **Open menu → QR Scanner → Camera Lab — Physical Scan**.
2. Keep the code out of view. Tap **Start Camera**, allow access, switch
   between the front and rear cameras, then leave the rear camera active.
3. Focus on the whole code. Expect **QR code detected**, a captured token
   and automatic camera stop. Tap **Verify ticket** and expect **Ticket is valid**.
4. Tap **Check in ticket → Yes, check in**. Scan the same code again and
   confirm the duplicate is rejected. Verify only one admission was recorded.
5. Point away from the code. Tap **Start Camera → Stop Camera** and confirm
   the preview disappears and the camera indicator turns off.

Remove only the mapping created above with `adb reverse --remove tcp:15173`.
For iOS/Safari, use a trusted HTTPS origin routing both the UI and `/api/v1` to
the isolated lab, or an authenticated local port forward on the phone. An
HTTP LAN IP is not a secure camera context. Keep certificate and browser
security checks enabled.

## Permissions and errors

The scanner handles these cases with user-friendly messages:

- Permission denied.
- No camera found.
- Camera already in use.
- Camera disconnected or unreadable.
- Unsupported or invalid camera selection.
- Insecure browser context.
- Failed camera initialization.
- Unreadable or missing QR image.
- Invalid QR token.

A retry is available by pressing **Start Camera** again. QR image upload and manual token entry remain fallbacks.

## Camera lifecycle

- Camera starts only after a user action.
- Repeated **Start Camera** clicks do not create duplicate scanner instances.
- **Stop Camera** releases video tracks.
- The camera stops when the panel unmounts or the page changes.
- Switching cameras stops the previous stream first.
- Failed starts clean up their scanner instance.

## QR image upload

- Accepted types: images only.
- Maximum size: 5 MB.
- Empty, oversized, and non-image files are rejected before decoding.
- Upload and camera scanning do not share the same `html5-qrcode` instance.

## Manual ticket verification

- Paste a QR token and click **Verify ticket**.
- Enter a ticket ID and click **Manual check-in**.
- The backend enforces event ownership, registration status, ticket status, and the check-in time window.

## Duplicate scan prevention

- Only callbacks from the active scanner are accepted. Capture invalidates
  that scanner before stopping it, so late frames cannot replace the token.
- **Check in ticket** opens the prompt and cannot submit it. Only **Yes, check
  in** submits a QR check-in. Changing the event or token clears the prompt.
- The check-in button is disabled while a request runs.
- The backend rejects duplicates with HTTP 409 and `code=already_checked_in`.
  Other 409s, including a closed window, are not displayed as prior admissions.
- Network retries do not replay check-in mutations.

## Check-in window

The server enforces the configured check-in window (defaults: 120 minutes before start through 180 minutes after end). The event must be active and published. Verifying a token does not itself admit a guest. The window was not disabled for testing.

## Camera troubleshooting

- If the camera does not start, check browser and OS permissions.
- Close other apps that may use the camera.
- Use Chrome or Edge on desktop; Safari on supported iOS versions.
- Use HTTPS for non-localhost origins.
- Fall back to QR image upload or manual token entry.

## Earlier focused regression results (physical lab)

- **9 backend tests passed** (5 QR/check-in tests and 4 related ticket,
  access and payment tests). One existing Starlette `TestClient` deprecation
  warning. The tests cover noncanonical signatures, wrong events, cancellation,
  early admission, duplicates and attendance. Two simultaneous requests for a
  separate PostgreSQL ticket returned one 200 and one 409 with one audit row.
- **Playwright** passed simulated video, image upload, manual ID, invalid token
  and invalid file checks. Permission denial/retry, switching, navigation with
  permission pending, page hide and leaving the scanner released tracks.
  The window-conflict UI message used a stubbed 409; the backend rejection
  was tested independently.
- **6/6 scanner widths** (1920, 1440, 1024, 768, 390, 360 px): working menu,
  measurable preview and scan canvas, no clipping or page overflow, and
  successful stop. **Zero axe violations** on all six streaming views and
  the idle, permission error, verification/confirmation and history views.
- Ruff lint/format for changed Python files, ESLint, Oxlint and the isolated
  Vite production build passed.

To repeat only responsive scanner checks, set `E2E_BASE_URL` and `E2E_API_URL`
to the isolated `127.0.0.1` origins (include `/api/v1` in the API URL).
Set `E2E_ORGANIZER_FILE` to a private file outside the repository containing
the test organizer email and password on separate lines. The organizer needs
an event. Optionally set `E2E_CHROMIUM_PATH`. From `frontend/`, run
`node e2e/responsive-axe.mjs --scanner`. This mode uses a simulated camera
and performs no registrations or admissions.

## Current automated scanner result (17 December 2026 final pass)

The full harness (`python3 scripts/e2e_harness.py --all`) reran the simulated
camera/QR suite on an isolated per-suite database: **6/6 scanner checks passed**
with 0 axe violations (idle, permission error, streaming at 1920/1440/1024/768/
390/360, verification/confirmation and history views). The authenticated suite
also passed explicit-confirmation check-in, duplicate-scan rejection and manual
check-in (87/87 overall). Signing keys were disposable per run. The physical
laptop/phone scans above remain historical evidence and were not repeated.
