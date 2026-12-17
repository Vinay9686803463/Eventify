"""Transactional messages. Queue acceptance is not a delivery receipt."""

from __future__ import annotations

import logging
import threading
from collections import deque
from datetime import datetime
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from html import escape as _html_escape
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from app.core.config import settings
from app.services import resend, smtp
from app.services.common import as_aware
from app.services.smtp import send as _send_smtp
from app.utils.email import mailbox

logger = logging.getLogger(__name__)

BRAND_PURPLE = "#7440E8"


class DeliveryQueue:
    """One daemon worker per process, no blocking on a full queue or SMTP."""

    def __init__(self, capacity: int = 200):
        self._capacity = capacity
        self._pending: deque[EmailMessage] = deque()
        self._condition = threading.Condition()
        self._worker: threading.Thread | None = None
        self._sending = False
        self.closed = False

    def submit(self, message: EmailMessage) -> bool:
        with self._condition:
            if self.closed or len(self._pending) >= self._capacity:
                logger.warning(
                    "Email rejected: queue %s", "closed" if self.closed else "full"
                )
                return False
            if self._worker is None:
                worker = threading.Thread(
                    target=self._run, name="eventify-email", daemon=True
                )
                worker.start()
                self._worker = worker
            self._pending.append(message)
            self._condition.notify_all()
            return True

    def _run(self) -> None:
        while True:
            with self._condition:
                self._condition.wait_for(lambda: self.closed or self._pending)
                if not self._pending:
                    return
                message = self._pending.popleft()
                self._sending = True
            try:
                _send(message)
            except Exception as exc:
                logger.warning("Email delivery failed: %s", _failure_reason(exc))
            finally:
                del message
                with self._condition:
                    self._sending = False
                    self._condition.notify_all()

    def drain(self, timeout: float = 2.0) -> bool:
        with self._condition:
            return self._condition.wait_for(
                lambda: not self._pending and not self._sending, timeout=timeout
            )

    def shutdown(self, timeout: float = 5.0) -> None:
        with self._condition:
            self.closed = True
            self._condition.notify_all()
        if self._worker:
            self._worker.join(timeout=timeout)
        with self._condition:
            if self._pending or self._sending:
                logger.warning(
                    "Email shutdown deadline: dropped=%d in_flight=%d",
                    len(self._pending),
                    int(self._sending),
                )
                self._pending.clear()


outbox = DeliveryQueue()


def wait_for_pending_emails(timeout: float = 2.0) -> bool:
    """Wait for queued emails to finish (used by tests)."""
    return outbox.drain(timeout=timeout)


def start_delivery() -> None:
    """Allow sequential application lifespans in the same interpreter."""
    global outbox
    if outbox.closed:
        outbox = DeliveryQueue()


def is_configured() -> bool:
    return settings.email_configured


def _send(message: EmailMessage) -> None:
    if settings.email_provider == "resend":
        resend.send(message)
        return
    _send_smtp(message)


def _failure_reason(exc: Exception) -> str:
    if settings.email_provider == "resend":
        return resend.failure_reason(exc)
    return smtp.failure_reason(exc)


def _enqueue(**fields) -> bool:
    if settings.email_provider == "none":
        return False
    try:
        if not is_configured():
            logger.warning("Email skipped: invalid email configuration; run --check")
            return False
        message = _build(**fields)
        # Serverless deployments (Vercel) can freeze background threads after
        # the response. HTTPS providers (Resend) are delivered inline too.
        if settings.email_inline_delivery or settings.email_provider == "resend":
            try:
                _send(message)
                return True
            except Exception as exc:
                logger.warning("Email delivery failed: %s", _failure_reason(exc))
                return False
        return outbox.submit(message)
    except Exception:
        logger.warning("Email preparation or queue submission failed")
        return False


def send_test_email(*, to_email: str) -> bool:
    """Send one explicit test email synchronously. Returns True on acceptance."""
    if not is_configured():
        raise RuntimeError("Email is not configured")
    provider_label = "Resend" if settings.email_provider == "resend" else "SMTP"
    message = _build(
        to_email=to_email,
        first_name="there",
        subject=f"Eventify {provider_label} test",
        heading="Eventify email test",
        intro=(
            f"This is a one-time test message confirming Eventify {provider_label} "
            "configuration. If you received this, email delivery is working."
        ),
        button_label="Open Eventify",
        button_url=frontend_url(),
        footnote=(
            "No action is required. This message was sent by an explicit admin test."
        ),
        text_intro=f"This is a one-time Eventify {provider_label} test message.",
    )
    _send(message)
    return True


def _sanitize_header(value: str) -> str:
    # Prevent header injection; stdlib also folds, but be explicit.
    return value.replace("\r", " ").replace("\n", " ").strip()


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
    message["Subject"] = _sanitize_header(subject)
    from_name = _sanitize_header(settings.resolved_from_name)
    sender = Address(
        display_name=from_name, addr_spec=mailbox(settings.resolved_from_email or "")
    )
    message["From"] = sender
    message["To"] = Address(addr_spec=mailbox(to_email))
    message["Date"] = formatdate(usegmt=True)
    message["Message-ID"] = make_msgid(domain=sender.domain)
    if settings.email_reply_to:
        message["Reply-To"] = Address(addr_spec=mailbox(settings.email_reply_to))

    safe_name = _html_escape(first_name)
    safe_heading = _html_escape(heading)
    safe_intro = _html_escape(intro).replace("\n", "<br>")
    safe_footnote = _html_escape(footnote)
    button_html = ""
    if button_label and button_url:
        safe_label = _html_escape(button_label)
        safe_url = _html_escape(button_url, quote=True)
        button_html = f"""
        <p style="margin:24px 0">
          <a href="{safe_url}" style="background:{BRAND_PURPLE};color:#ffffff;
             padding:12px 24px;border-radius:10px;text-decoration:none;
             font-weight:600;display:inline-block">{safe_label}</a>
        </p>
        <p style="color:#64748B;font-size:13px;word-break:break-all">
          Or copy this link:<br>{safe_url}
        </p>"""
    html = f"""<!DOCTYPE html>
<html lang="en"><head>
<meta name="viewport" content="width=device-width,initial-scale=1">
</head><body style="margin:0;background:#F4F0FF;padding:16px;
font-family:Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff;
border-radius:16px;padding:28px 20px;overflow-wrap:anywhere">
    <div style="font-size:22px;font-weight:800;color:#18212F;margin-bottom:20px">
      Event<span style="color:{BRAND_PURPLE}">ify</span>
    </div>
    <h1 style="font-size:22px;color:#18212F;margin:0 0 12px">{safe_heading}</h1>
    <p style="color:#475569;line-height:1.7;margin:0">Hi {safe_name},</p>
    <p style="color:#475569;line-height:1.7">{safe_intro}</p>
    {button_html}
    <p style="color:#64748B;font-size:13px;line-height:1.7;margin-top:24px">
      {safe_footnote}
    </p>
    <p style="font-size:13px;color:#475569;border-top:1px solid #E2E8F0;
    padding-top:16px">Eventify · Account and event notifications</p>
  </div>
</body></html>"""

    text_lines = [f"Eventify — {heading}", "", f"Hi {first_name},", "", text_intro, ""]
    if button_url:
        text_lines += [f"{button_label}: {button_url}", ""]
    text_lines.append(footnote)
    message.set_content("\n".join(text_lines))
    message.add_alternative(html, subtype="html")
    return message


def frontend_url() -> str:
    return settings.resolved_frontend_url


def send_password_reset_email(*, user, token: str) -> bool:
    # URL fragments never go to the frontend server, proxies or access logs.
    reset_url = f"{frontend_url()}/reset-password#{urlencode({'token': token})}"
    return _enqueue(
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


def send_email_verification_email(*, user, token: str) -> bool:
    verify_url = f"{frontend_url()}/verify-email#{urlencode({'token': token})}"
    return _enqueue(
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
            "This link expires in 24 hours. Request a new link from My Profile. "
            "If you didn’t create an Eventify account, ignore this email."
        ),
        text_intro=(
            "Confirm this email address to finish setting up your "
            "Eventify account (optional — you can keep using Eventify "
            "while unverified):"
        ),
    )


def send_welcome_email(*, user) -> bool:
    """Welcome email sent once at registration (best-effort)."""
    return _enqueue(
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


def send_event_cancelled_email(*, user, event) -> bool:
    """Event cancellation email (best-effort; in-app notification is primary)."""
    when = _event_when(event)
    title = getattr(event, "title", "an event you booked")
    intro = (
        f"{title}, scheduled for {when}, has been cancelled.\n"
        f"Venue: {_event_location(event)}\n\n"
        "This event will not take place. Eventify demo payments do not "
        "charge your account, so no refund is needed."
    )
    return _enqueue(
        to_email=user.email,
        first_name=user.full_name,
        subject=f"Event cancelled — {title}",
        heading="Event cancelled",
        intro=intro,
        button_label="View my bookings",
        button_url=f"{frontend_url()}/attendee?section=bookings",
        footnote=(
            "We're sorry for the inconvenience. You can find similar events on Explore."
        ),
        text_intro=intro,
    )


def _event_when(event) -> str:
    start = getattr(event, "start_datetime", None)
    if not isinstance(start, datetime):
        return "see the event page"
    local = as_aware(start).astimezone(ZoneInfo("Asia/Kolkata"))
    return local.strftime("%d %b %Y, %I:%M %p IST")


def _event_location(event) -> str:
    venue = getattr(event, "venue", None)
    kind = getattr(event, "event_type", None)
    if kind == "online":
        return "Online"
    location = (
        f"{venue.name}, {venue.address}, {venue.city}" if venue else "To be announced"
    )
    return f"{location} and online" if kind == "hybrid" else location


def send_waitlist_email(
    *, user, title: str, event_id: int, message: str, choose: bool
) -> bool:
    path = f"/event/{event_id}" if choose else "/attendee?section=bookings"
    intro = f"{title}: {message}"
    return _enqueue(
        to_email=user.email,
        first_name=user.full_name,
        subject=f"Waitlist update — {title}",
        heading="Waitlist update",
        intro=intro,
        text_intro=intro,
        button_label="View event" if choose else "View my bookings",
        button_url=frontend_url() + path,
        footnote="No real payment has been taken.",
    )


def send_booking_email(*, user, registration, event, confirmed: bool) -> bool:
    """Booking outcome email (best-effort; in-app notification is primary)."""
    when = _event_when(event)
    title = event.title if event else "your event"
    location = _event_location(event)
    amount = registration.total_amount
    total = f"{getattr(event, 'currency', 'INR')} {amount:,.2f}" if amount else "Free"
    status = "confirmed" if confirmed else "cancelled"
    intro = (
        f"Your booking for {title} is {status}.\n\n"
        f"Booking reference: {registration.registration_number}\n"
        f"Starts: {when}\nVenue: {location}\n"
        f"Tickets: {registration.quantity}\nTotal: {total}"
    )
    footnote = (
        "Simulated demo payment only — no real charge was made."
        if amount
        else "Free registration — nothing was charged."
    )
    if confirmed:
        subject = f"Booking confirmed — {title}"
        heading = "You're booked!"
        intro += "\n\nFind QR tickets in My Tickets and your receipt in My Bookings."
    else:
        subject = f"Booking cancelled — {title}"
        heading = "Booking cancelled"
        intro += "\n\nSeats have been released. This booking is no longer valid."
    section = "tickets" if confirmed else "bookings"
    return _enqueue(
        to_email=user.email,
        first_name=user.full_name,
        subject=subject,
        heading=heading,
        intro=intro,
        button_label="View my tickets" if confirmed else "View my bookings",
        button_url=f"{frontend_url()}/attendee?section={section}",
        footnote=footnote,
        text_intro=intro,
    )
