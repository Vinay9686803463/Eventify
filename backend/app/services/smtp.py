"""Shared, certificate-verified SMTP transport for the worker and diagnostics."""

import logging
import smtplib
import socket
import ssl
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from email.message import EmailMessage

from email_validator import validate_email

from app.core.config import settings

logger = logging.getLogger(__name__)
SMTP_TIMEOUT = 15


def mailbox(value: str) -> str:
    """Accept one mailbox only, never a list, display name or extra header."""
    return validate_email(
        value, check_deliverability=False, allow_display_name=False
    ).normalized


def is_gmail() -> bool:
    return (settings.smtp_host or "").lower() == "smtp.gmail.com"


def _password() -> str:
    password = settings.smtp_password or ""
    # Google displays the App Password in groups of four.
    return password.replace(" ", "") if is_gmail() else password


def configuration_errors() -> list[str]:
    """Actionable, static messages only. Never include values or server replies."""
    errors = []
    if settings.email_provider != "smtp":
        errors.append("Set EMAIL_PROVIDER=smtp to enable delivery.")
    if not settings.smtp_host:
        errors.append("Set SMTP_HOST.")
    if not (settings.smtp_use_tls or settings.smtp_use_ssl):
        errors.append("Enable SMTP_USE_TLS (STARTTLS) or SMTP_USE_SSL (implicit TLS).")
    for key, value in (
        ("SMTP_FROM_EMAIL or EMAIL_FROM_ADDRESS", settings.resolved_from_email),
        ("EMAIL_REPLY_TO", settings.email_reply_to),
    ):
        if key == "EMAIL_REPLY_TO" and not value:
            continue
        try:
            mailbox(value or "")
        except ValueError:
            errors.append(f"Set {key} to one valid mailbox.")
    username = settings.smtp_username or ""
    if is_gmail() or username or settings.smtp_password:
        if not username:
            errors.append("Set SMTP_USERNAME.")
        if not settings.smtp_password:
            errors.append("Set SMTP_PASSWORD.")
    if is_gmail():
        if settings.smtp_port != (465 if settings.smtp_use_ssl else 587):
            errors.append("Gmail requires port 587 with STARTTLS or 465 with SSL.")
        if username.casefold() != (settings.resolved_from_email or "").casefold():
            errors.append("Use the full Gmail SMTP_USERNAME as SMTP_FROM_EMAIL.")
        password = _password()
        if not (len(password) == 16 and password.isascii() and password.isalnum()):
            errors.append("SMTP_PASSWORD must be a 16-character Google App Password.")
    return errors


def failure_reason(exc: Exception) -> str:
    """Do not log SMTP error text: it can echo a recipient or credentials."""
    if isinstance(exc, ssl.SSLCertVerificationError):
        return "Certificate verification failed; check SMTP_HOST, clock and CA trust."
    if isinstance(exc, ssl.SSLError):
        return "TLS negotiation failed; check port and TLS mode."
    if isinstance(exc, socket.gaierror):
        return "DNS lookup failed; check SMTP_HOST and DNS."
    if isinstance(exc, TimeoutError):
        return "SMTP timed out; check network and outbound SMTP restrictions."
    if isinstance(exc, smtplib.SMTPAuthenticationError):
        return "Authentication rejected; check username, App Password and relay policy."
    if isinstance(exc, smtplib.SMTPSenderRefused):
        return "Sender rejected; check authorized From identity."
    if isinstance(exc, smtplib.SMTPRecipientsRefused):
        return "Recipient rejected; check the approved address and relay restrictions."
    if isinstance(exc, smtplib.SMTPServerDisconnected):
        return "Server disconnected; check connection and provider restrictions."
    if isinstance(exc, smtplib.SMTPNotSupportedError):
        return "Required SMTP capability unavailable; check STARTTLS and AUTH support."
    if isinstance(exc, smtplib.SMTPResponseException):
        return f"Relay returned SMTP {exc.smtp_code}; check quota and relay policy."
    if isinstance(exc, OSError):
        return "SMTP connection failed; check host, port and network access."
    return "Unexpected mail error."


@contextmanager
def connection(
    report: Callable[[str], None] | None = None,
) -> Iterator[smtplib.SMTP]:
    if configuration_errors():
        raise ValueError("Invalid SMTP configuration")
    host = settings.smtp_host
    context = ssl.create_default_context()
    if settings.smtp_use_ssl:
        server = smtplib.SMTP_SSL(
            host, settings.smtp_port, timeout=SMTP_TIMEOUT, context=context
        )
    else:
        server = smtplib.SMTP(host, settings.smtp_port, timeout=SMTP_TIMEOUT)
    try:
        if report:
            report("TCP and SMTP greeting: OK")
        if not settings.smtp_use_ssl:
            server.ehlo()
            server.starttls(context=context)
        server.ehlo()
        if report:
            mode = "Implicit TLS" if settings.smtp_use_ssl else "STARTTLS"
            report(f"{mode}: OK (certificate and hostname verified)")
        if settings.smtp_username:
            server.login(settings.smtp_username, _password())
            if report:
                report("SMTP authentication: OK")
        elif report:
            report("SMTP authentication: not configured for this relay")
        yield server
    finally:
        # After a final positive DATA reply, a failed QUIT must not lead to a
        # second submission or a false negative for an accepted message.
        try:
            server.quit()
        except OSError:
            logger.warning("SMTP QUIT failed; closing connection")
        finally:
            server.close()


def send(message: EmailMessage) -> None:
    recipient = message["To"].addresses
    if len(recipient) != 1 or message["Cc"] or message["Bcc"]:
        raise ValueError("Exactly one recipient required")
    with connection() as server:
        refused = server.send_message(message, to_addrs=[recipient[0].addr_spec])
        if refused:
            raise smtplib.SMTPRecipientsRefused(refused)
