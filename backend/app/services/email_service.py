"""Transactional email delivery via environment-configured SMTP.

Graceful by design: when ``EMAIL_PROVIDER`` is not ``smtp`` (or SMTP
settings are incomplete) every send is a logged no-op returning False —
callers must never depend on delivery for correctness, and failures are
logged without recipient addresses, tokens, or message bodies.

Only the standard library is used (no new dependencies). Any SMTP relay
works: Amazon SES SMTP, SendGrid/Mailgun SMTP endpoints, aWorkspace
relay, or a local developer SMTP stub (e.g. Mailpit on :1025).
"""

from __future__ import annotations

import logging
import smtplib
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from email.message import EmailMessage
from threading import Thread

from app.core.config import settings

logger = logging.getLogger(__name__)

BRAND_PURPLE = "#7440E8"


def is_configured() -> bool:
    return settings.email_configured


def _send_smtp(message: EmailMessage) -> None:
    """Deliver one message via the configured SMTP relay (blocking)."""
    assert settings.smtp_host is not None  # guarded by is_configured()
    timeout = 15
    if settings.smtp_use_ssl:
        with smtplib.SMTP_SSL(
            settings.smtp_host, settings.smtp_port, timeout=timeout
        ) as server:
            if settings.smtp_username:
                server.login(settings.smtp_username, settings.smtp_password or "")
            server.send_message(message)
        return
    with smtplib.SMTP(
        settings.smtp_host, settings.smtp_port, timeout=timeout
    ) as server:
        server.ehlo()
        if settings.smtp_use_tls:
            server.starttls()
            server.ehlo()
        if settings.smtp_username:
            server.login(settings.smtp_username, settings.smtp_password or "")
        server.send_message(message)


_executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="eventify-email")


def _deliver(message: EmailMessage) -> bool:
    """Queue delivery in the background; returns True if accepted.

    SMTP latency (up to the socket timeout) must never delay booking or
    auth responses. Trade-off: queued mail can be lost on abrupt process
    shutdown — acceptable for best-effort transactional notifications;
    in-app notifications remain the durable record.
    """
    if not is_configured():
        logger.warning(
            "Email delivery skipped: EMAIL_PROVIDER is not configured "
            "(set EMAIL_PROVIDER=smtp with SMTP_HOST/SMTP_FROM_EMAIL)"
        )
        return False

    def _run() -> None:
        try:
            _send_smtp(message)
        except Exception:
            logger.warning("Email delivery failed", exc_info=False)

    _executor.submit(_run)
    return True


def _deliver_async(message: EmailMessage) -> bool:
    """Fire-and-forget delivery so SMTP latency never blocks API responses.

    Reliability note: this is in-process best-effort (no durable queue).
    Failures are logged; booking/auth state is never rolled back.
    Returns False when delivery is not configured; True when queued.
    """
    if not is_configured():
        return _deliver(message)

    def _run() -> None:
        try:
            _send_smtp(message)
        except Exception:
            logger.warning("Email delivery failed (async)", exc_info=False)

    Thread(target=_run, name="eventify-email", daemon=True).start()
    return True


def _build(
    *,
    to_email: str,
    first_name: str,
    subject: str,
    heading: str,
    intro: str,
    button_label: str | None,
    button_url: str | None,
    footnote: str,
    text_intro: str,
) -> EmailMessage:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = f"{settings.resolved_from_name} <{settings.resolved_from_email}>"
    message["To"] = to_email
    if settings.email_reply_to:
        message["Reply-To"] = settings.email_reply_to

    button_html = ""
    if button_label and button_url:
        button_html = f"""
        <p style="margin:24px 0">
          <a href="{button_url}" style="background:{BRAND_PURPLE};color:#ffffff;
             padding:12px 24px;border-radius:10px;text-decoration:none;
             font-weight:600;display:inline-block">{button_label}</a>
        </p>
        <p style="color:#64748B;font-size:13px;word-break:break-all">
          Or copy this link:<br>{button_url}
        </p>"""
    html = f"""<!DOCTYPE html>
<html><body style="margin:0;background:#F4F0FF;padding:24px;
font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff;
border-radius:16px;padding:36px 32px">
    <div style="font-size:22px;font-weight:800;color:#18212F;margin-bottom:20px">
      Event<span style="color:{BRAND_PURPLE}">ify</span>
    </div>
    <h1 style="font-size:22px;color:#18212F;margin:0 0 12px">{heading}</h1>
    <p style="color:#475569;line-height:1.7;margin:0">Hi {first_name},</p>
    <p style="color:#475569;line-height:1.7">{intro}</p>
    {button_html}
    <p style="color:#64748B;font-size:13px;line-height:1.7;margin-top:24px">
      {footnote}
    </p>
  </div>
</body></html>"""

    text_lines = [f"Hi {first_name},", "", text_intro, ""]
    if button_url:
        text_lines += [f"{button_label}: {button_url}", ""]
    text_lines.append(footnote)
    message.set_content("\n".join(text_lines))
    message.add_alternative(html, subtype="html")
    return message


def frontend_url() -> str:
    return settings.resolved_frontend_url


def send_password_reset_email(*, user, token: str) -> bool:
    reset_url = f"{frontend_url()}/reset-password?token={token}"
    message = _build(
        to_email=user.email,
        first_name=user.full_name,
        subject="Reset your Eventify password",
        heading="Reset your password",
        intro=(
            "We received a request to reset your Eventify password. "
            "Use the button below to choose a new password. This link "
            "expires in 15 minutes and can be used once."
        ),
        button_label="Reset password",
        button_url=reset_url,
        footnote=(
            "If you didn't request this, you can safely ignore this "
            "email — your password will not change."
        ),
        text_intro=(
            "We received a request to reset your Eventify password. "
            "Open the link below (expires in 15 minutes, single use):"
        ),
    )
    return _deliver_async(message)


def send_email_verification_email(*, user, token: str) -> bool:
    verify_url = f"{frontend_url()}/verify-email?token={token}"
    message = _build(
        to_email=user.email,
        first_name=user.full_name,
        subject="Verify your Eventify email",
        heading="Verify your email",
        intro=(
            "Confirm this email address to finish setting up your "
            "Eventify account. You can keep using Eventify while "
            "unverified — verification is optional."
        ),
        button_label="Verify email",
        button_url=verify_url,
        footnote=(
            "If you didn't create an Eventify account, you can safely "
            "ignore this email."
        ),
        text_intro=(
            "Confirm this email address to finish setting up your "
            "Eventify account (optional — you can keep using Eventify "
            "while unverified):"
        ),
    )
    return _deliver_async(message)


def send_welcome_email(*, user) -> bool:
    """Welcome email sent once at registration (best-effort)."""
    message = _build(
        to_email=user.email,
        first_name=user.full_name,
        subject="Welcome to Eventify",
        heading="Welcome to Eventify",
        intro=(
            "Your Eventify account is ready. Discover events, book "
            "tickets, and manage everything from your dashboard. "
            "A separate email will let you verify your address "
            "(optional — you can keep using Eventify either way)."
        ),
        button_label="Explore events",
        button_url=f"{frontend_url()}/explore",
        footnote=(
            "If you didn't create this account, you can safely ignore this email."
        ),
        text_intro=(
            "Your Eventify account is ready. Discover events and book tickets:"
        ),
    )
    return _deliver_async(message)


def send_event_cancelled_email(*, user, event) -> bool:
    """Event cancellation email (best-effort; in-app notification is primary)."""
    when = _event_when(event)
    title = getattr(event, "title", "an event you booked")
    message = _build(
        to_email=user.email,
        first_name=user.full_name,
        subject=f"Event cancelled — {title}",
        heading="Event cancelled",
        intro=(
            f"{title} (starting {when}) has been cancelled by the "
            "organizer. Any active bookings for it were cancelled "
            "and reserved seats released. Refund terms, if any, are "
            "set by the organizer."
        ),
        button_label="View my bookings",
        button_url=f"{frontend_url()}/attendee",
        footnote=(
            "We're sorry for the inconvenience. You can find similar events on Explore."
        ),
        text_intro=(
            f"{title} (starting {when}) has been cancelled by the "
            "organizer and your active bookings were released."
        ),
    )
    return _deliver_async(message)


def _event_when(event) -> str:
    start = getattr(event, "start_datetime", None)
    return start.isoformat() if isinstance(start, datetime) else "see the event page"


def send_booking_email(*, user, registration, event, confirmed: bool) -> bool:
    """Booking outcome email (best-effort; in-app notification is primary)."""
    when = _event_when(event)
    title = event.title if event else "your event"
    if confirmed:
        subject = f"Booking confirmed — {title}"
        heading = "You're booked!"
        intro = (
            f"Your booking for {title} is confirmed. It starts at {when}. "
            f"Booking reference: {registration.registration_number} "
            f"({registration.quantity} ticket(s), total "
            f"{registration.total_amount} {getattr(event, 'currency', 'INR')}). "
            "Your QR tickets are in My Tickets on Eventify."
        )
        footnote = (
            "This is a simulated demo payment confirmation — no real charge was made."
            if float(registration.total_amount) > 0
            else "Free registration — nothing was charged."
        )
        text_intro = intro
    else:
        subject = f"Booking cancelled — {title}"
        heading = "Booking cancelled"
        intro = (
            f"Your booking for {title} ({registration.registration_number}) "
            "was cancelled and any reserved seats were released."
        )
        footnote = (
            "If you didn't cancel this booking, sign in to "
            "Eventify and check My Bookings."
        )
        text_intro = intro
    message = _build(
        to_email=user.email,
        first_name=user.full_name,
        subject=subject,
        heading=heading,
        intro=intro,
        button_label="View my tickets" if confirmed else "View my bookings",
        button_url=f"{frontend_url()}/attendee",
        footnote=footnote,
        text_intro=text_intro,
    )
    return _deliver_async(message)
