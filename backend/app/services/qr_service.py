from __future__ import annotations

import base64
import hashlib
import hmac
import io
import json
from datetime import UTC, datetime

import segno

from app.core.config import settings


class QRTokenError(ValueError):
    pass


def _signing_key() -> bytes:
    secret = settings.qr_signing_secret
    if secret:
        return secret.encode("utf-8")
    # Derive a separate key from JWT secret without reusing it directly.
    return hmac.new(
        settings.eventify_jwt_secret.encode("utf-8"),
        b"eventify-qr-signing-v1",
        hashlib.sha256,
    ).digest()


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def build_qr_payload(
    *, ticket_id: int, event_id: int, registration_number: str
) -> dict:
    return {
        "v": 1,
        "tid": ticket_id,
        "eid": event_id,
        "rn": registration_number,
        "iat": int(datetime.now(UTC).timestamp()),
    }


def encode_qr_token(payload: dict) -> str:
    body = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    sig = hmac.new(_signing_key(), body, hashlib.sha256).digest()
    return f"{_b64encode(body)}.{_b64encode(sig)}"


def decode_qr_token(token: str) -> dict:
    try:
        body_part, sig_part = token.split(".", 1)
        body = _b64decode(body_part)
        sig = _b64decode(sig_part)
    except Exception as exc:
        raise QRTokenError("Invalid QR token format") from exc

    # Reject non-canonical base64 (padding-bit tampering) and signature
    # tampering that decodes to the same bytes.
    if _b64encode(body) != body_part or _b64encode(sig) != sig_part:
        raise QRTokenError("Invalid QR token format")

    expected = hmac.new(_signing_key(), body, hashlib.sha256).digest()
    if not hmac.compare_digest(_b64encode(expected), sig_part):
        raise QRTokenError("Invalid QR signature")

    try:
        payload = json.loads(body.decode("utf-8"))
    except Exception as exc:
        raise QRTokenError("Invalid QR payload") from exc

    if not isinstance(payload, dict) or payload.get("v") != 1:
        raise QRTokenError("Unsupported QR payload")
    for key in ("tid", "eid", "rn", "iat"):
        if key not in payload:
            raise QRTokenError("Invalid QR payload")
    return payload


def qr_png_bytes(token: str) -> bytes:
    qr = segno.make(token, micro=False, error="m")
    buf = io.BytesIO()
    qr.save(buf, kind="png", scale=6, border=2)
    return buf.getvalue()


def qr_svg_text(token: str) -> str:
    qr = segno.make(token, micro=False, error="m")
    buf = io.BytesIO()
    qr.save(buf, kind="svg", scale=6, border=2)
    return buf.getvalue().decode("utf-8")
