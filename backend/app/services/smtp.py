"""Shared, certificate-verified SMTP transport for the worker and diagnostics."""

import logging
import smtplib
import socket
import ssl
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)
SMTP_TIMEOUT = 15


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
    if isinstance(exc, smtplib.SMTPHeloError):
        return "Failed SMTP greeting; check host and relay policy."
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
    if not settings.email_configured:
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
            if server.ehlo()[0] != 250:
                raise smtplib.SMTPHeloError(0, b"EHLO failed")
            server.starttls(context=context)
        if server.ehlo()[0] != 250:
            raise smtplib.SMTPHeloError(0, b"Secure EHLO failed")
        if report:
            mode = "Implicit TLS" if settings.smtp_use_ssl else "STARTTLS"
            report(f"{mode}: OK (certificate and hostname verified)")
        if settings.smtp_username:
            server.login(settings.smtp_username, settings.smtp_login_password)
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
