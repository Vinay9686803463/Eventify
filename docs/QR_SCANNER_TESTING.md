# QR Scanner Testing

## Architecture

The QR scanner lives in `QrScannerPanel` inside `frontend/src/pages/organizer/OrganizerDashboardPage.jsx`.
It uses the `html5-qrcode` library and talks to the backend through `attendanceApi` in `frontend/src/api/client.js`.

Flow:

1. Organizer selects an event.
2. Organizer starts the camera or uploads a QR image.
3. `html5-qrcode` decodes a QR token.
4. The token is placed in the QR token field.
5. Organizer clicks **Verify ticket**. The backend checks the HMAC signature and event ownership.
6. Organizer clicks **Check in ticket** and confirms. The backend locks the ticket row and writes an attendance audit row.

Manual check-in by ticket ID is also available.

## Camera setup

- Camera access needs a secure context: HTTPS in production, `http://localhost` in development.
- Browser and OS camera permissions must be granted.
- Only one application should use the camera at a time.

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

- A captured QR code sets a guard flag.
- One detection creates at most one token capture.
- Check-in requires explicit confirmation.
- The check-in button is disabled while a request runs.
- The backend rejects duplicate check-ins with HTTP 409.
- Network retries do not replay check-in mutations.

## Check-in window

The server enforces a check-in window around the event start and end times.
The window is not disabled for testing.

## Camera troubleshooting

- If the camera does not start, check browser and OS permissions.
- Close other apps that may use the camera.
- Use Chrome or Edge on desktop; Safari on supported iOS versions.
- Use HTTPS for non-localhost origins.
- Fall back to QR image upload or manual token entry.

## Automated test results

- Backend: `python -m pytest` -> 110 passed.
- Backend lint: `ruff check` and `ruff format --check` passed.
- Frontend lint: `npm run lint` and `npm run lint:ox` passed.
- Frontend build: `npm run build` passed.
- Browser smoke: passed with no console errors.
- Simulated camera test: `getUserMedia` succeeded in Chromium with a fake device.

## Simulated camera test results

- Camera initialization succeeded with a fake video device.
- This is not physical hardware verification.

## Physical camera test results

- Hardware present: Integrated Webcam HD (`/dev/video0`, `/dev/video1`).
- Physical scan verification was not completed. It requires a second device showing a test QR ticket and user participation.
- No physical camera result is claimed.

## Remaining hardware-specific limitations

- Physical camera behavior on real devices, including focus, lighting, and camera switching, still needs manual verification.
- Mobile rear-camera preference and touch targets need verification on real phones.
EOF
echo done