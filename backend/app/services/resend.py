"""HTTPS email transport for serverless hosts (Resend).

Vercel Functions cannot open outbound SMTP ports (25/465/587), so transactional
mail is submitted through Resend's REST API over HTTPS. ``httpx`` is already a
runtime dependency, so this adds no new package to the serverless bundle.

The module deliberately mirrors :mod:`app.services.smtp`: one recipient per
message, no provider text or credentials in logs, and graceful failure.
"""

import logging
from email.message import EmailMessage
from email.utils import formataddr

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_ENDPOINT = "https://api.resend.com/emails"
RESEND_TIMEOUT_SECONDS = 15.0


def failure_reason(exc: Exception) -> str:
    """Map an upstream failure to a short message that cannot leak secrets."""
    if isinstance(exc, httpx.TimeoutException):
        return "Email provider timed out; check network and function duration."
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
        if code in (401, 403):
            return "Email provider rejected the API key; check RESEND_API_KEY."
        if code == 429:
            return "Email provider rate limit reached; retry later."
        if 400 <= code < 500:
            return f"Email provider rejected the request (HTTP {code}); check sender."
        return f"Email provider server error (HTTP {code}); retry later."
    if isinstance(exc, httpx.HTTPError):
        return "Email provider connection failed; check outbound HTTPS access."
    return "Unexpected email provider error."


def _payload(message: EmailMessage) -> dict:
    """Build a minimal Resend payload from the same EmailMessage used by SMTP."""
    recipients = message["To"].addresses
    if len(recipients) != 1 or message["Cc"] or message["Bcc"]:
        raise ValueError("Exactly one recipient required")
    sender = message["From"].addresses[0]
    payload: dict = {
        "from": formataddr((sender.display_name, sender.addr_spec)),
        "to": [recipients[0].addr_spec],
        "subject": str(message["Subject"]),
    }
    html_part = message.get_body(preferencelist=("html",))
    text_part = message.get_body(preferencelist=("plain",))
    if html_part is not None:
        payload["html"] = html_part.get_content()
    if text_part is not None:
        payload["text"] = text_part.get_content()
    if message["Reply-To"]:
        payload["reply_to"] = [
            address.addr_spec for address in message["Reply-To"].addresses
        ]
    return payload


def send(message: EmailMessage) -> None:
    """Send one message via Resend. Raises on any non-2xx/upstream error."""
    if not (settings.resend_api_key or "").strip():
        raise ValueError("RESEND_API_KEY is not configured")
    headers = {
        "Authorization": f"Bearer {settings.resend_api_key}",
        "Content-Type": "application/json",
    }
    # Best-effort idempotency to reduce duplicate sends on retries/timeouts.
    msg_id = (message.get("Message-ID") or "").strip().strip("<>")
    if msg_id:
        headers["Idempotency-Key"] = msg_id[:256]
    response = httpx.post(
        RESEND_ENDPOINT,
        headers=headers,
        json=_payload(message),
        timeout=RESEND_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
