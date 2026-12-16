"""Only fakes here: even the diagnostic command must never touch a relay."""

import smtplib
import ssl
from email.message import EmailMessage
from threading import Event, current_thread
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.services import email_service
from scripts.test_email import main


@pytest.fixture()
def relay(monkeypatch):
    server = Mock()
    server.ehlo.return_value = (250, b"OK")
    server.noop.return_value = (250, b"OK")
    server.send_message.return_value = {}
    starttls = Mock(return_value=server)
    implicit = Mock(return_value=server)
    monkeypatch.setattr(smtplib, "SMTP", starttls)
    monkeypatch.setattr(smtplib, "SMTP_SSL", implicit)
    monkeypatch.setattr(settings, "email_provider", "smtp")
    monkeypatch.setattr(settings, "smtp_host", "smtp.gmail.com")
    monkeypatch.setattr(settings, "smtp_username", "no-reply@example.com")
    monkeypatch.setattr(settings, "smtp_password", "aaaa bbbb cccc dddd")
    return server, starttls, implicit


@pytest.mark.parametrize("use_ssl", [False, True])
def test_connection_diagnostic_requires_verified_tls_before_login(
    relay, monkeypatch, use_ssl, capsys
):
    server, starttls, implicit = relay
    monkeypatch.setattr(settings, "smtp_use_ssl", use_ssl)
    monkeypatch.setattr(settings, "smtp_port", 465 if use_ssl else 587)
    monkeypatch.setattr("socket.getaddrinfo", Mock(return_value=[]))
    assert main(["--check"]) == 0
    starttls.assert_not_called()
    implicit.assert_not_called()
    assert main(["--connect"]) == 0
    if use_ssl:
        starttls.assert_not_called()
        server.starttls.assert_not_called()
        context = implicit.call_args.kwargs["context"]
    else:
        implicit.assert_not_called()
        context = server.starttls.call_args.kwargs["context"]
        calls = [call[0] for call in server.method_calls]
        assert calls[:4] == ["ehlo", "starttls", "ehlo", "login"]
    assert context.verify_mode == ssl.CERT_REQUIRED and context.check_hostname
    server.login.assert_called_once_with("no-reply@example.com", "aaaabbbbccccdddd")
    server.send_message.assert_not_called()
    server.close.assert_called_once()
    output = capsys.readouterr().out
    assert "example.com" not in output and "aaaa" not in output


def test_certificate_failure_never_falls_back_or_authenticates(relay, capsys):
    server, _, _ = relay
    server.starttls.side_effect = ssl.SSLCertVerificationError("sensitive")
    assert main(["--send", "--to", "recipient@example.com"]) == 3
    output = capsys.readouterr().out
    assert "Certificate verification failed" in output and "sensitive" not in output
    server.login.assert_not_called()
    server.send_message.assert_not_called()
    server.close.assert_called_once()


def test_one_shot_diagnostic_enforces_single_envelope_recipient(relay, capsys):
    server, _, _ = relay
    for args in ([], ["--to", "first@example.com", "--to", "other@example.com"]):
        with pytest.raises(SystemExit):
            main(["--send", *args])
    for invalid in (
        "first@example.com,other@example.com",
        "first@example.com\r\nBcc: other@example.com",
        "Name <first@example.com>",
        "not-an-address",
    ):
        assert main(["--send", "--to", invalid]) == 2
    server.send_message.assert_not_called()
    server.quit.side_effect = smtplib.SMTPServerDisconnected("sensitive")
    assert main(["--send", "--to", "first@example.com"]) == 0
    server.send_message.assert_called_once()
    args, kwargs = server.send_message.call_args
    assert args[0]["Subject"] == "Eventify SMTP test"
    assert kwargs == {"to_addrs": ["first@example.com"]}
    output = capsys.readouterr()
    assert "Inbox delivery is unconfirmed" in output.out
    assert "example.com" not in output.err + output.out


@pytest.mark.parametrize(
    "key,value",
    [
        ("smtp_from_email", None),
        ("smtp_from_email", "other@example.com"),
        ("email_reply_to", "first@example.com,second@example.com"),
        ("smtp_password", "not-an-app-password"),
        ("smtp_username", ""),
        ("smtp_port", 465),
        ("smtp_use_tls", False),
    ],
)
def test_bad_config_fails_closed_without_network(relay, monkeypatch, key, value):
    _, starttls, implicit = relay
    monkeypatch.setattr(settings, key, value)
    assert main(["--connect"]) == 1
    assert not settings.email_configured
    user = SimpleNamespace(email="customer@example.com", full_name="Test")
    assert not email_service.send_welcome_email(user=user)
    starttls.assert_not_called()
    implicit.assert_not_called()


def test_smtp_rejection_does_not_echo_server_text_or_retry(relay, capsys):
    server, _, _ = relay
    server.login.side_effect = smtplib.SMTPAuthenticationError(
        535, b"do not print this user@example.com"
    )
    assert main(["--send", "--to", "user@example.com"]) == 3
    output = capsys.readouterr().out
    assert "Authentication rejected" in output
    assert "example.com" not in output and "do not print" not in output
    server.login.assert_called_once()
    server.close.assert_called_once()
    server.send_message.assert_not_called()


def test_frontend_origin_and_mail_setting_precedence():
    config = Settings(
        _env_file=None,
        FRONTEND_BASE_URL="https://events.example.com/",
        EMAIL_FROM_ADDRESS="backup@example.com",
        EMAIL_FROM_NAME="Primary",
        SMTP_FROM_NAME="Backup",
        SMTP_FROM_EMAIL="first@example.com",
    )
    assert config.resolved_frontend_url == "https://events.example.com"
    assert config.resolved_from_email == "first@example.com"
    assert config.resolved_from_name == "Primary"
    for url in (
        "javascript:alert(1)",
        "http://events.example.com",
        "https://example.com/path",
        "https://user@example.com",
        "https://example.com?token=ignored",
        "https://example.com#fragment",
    ):
        with pytest.raises(ValidationError):
            Settings(_env_file=None, FRONTEND_BASE_URL=url)


def test_worker_handles_failure_and_saturation_without_waiting(monkeypatch, caplog):
    queue = email_service.DeliveryQueue(capacity=1)
    started, release = Event(), Event()
    workers = []

    def slow_send(message):
        workers.append(current_thread())
        if len(workers) == 1:
            started.set()
            release.wait(timeout=5)
            raise RuntimeError("sensitive mail contents")

    monkeypatch.setattr(email_service, "_send_smtp", slow_send)
    try:
        assert queue.submit(EmailMessage()) and started.wait(timeout=2)
        assert queue.submit(EmailMessage())
        assert not queue.submit(EmailMessage())
        assert not queue.drain(timeout=0.01)
    finally:
        release.set()
        queue.shutdown()
    assert len(workers) == 2 and workers[0] is workers[1]
    assert not workers[0].is_alive() and not queue.submit(EmailMessage())
    assert "Email delivery failed" in caplog.text
    assert "sensitive" not in caplog.text


def test_shutdown_deadline_drops_pending_mail_without_hanging(monkeypatch, caplog):
    queue = email_service.DeliveryQueue()
    started, release = Event(), Event()
    sends = []

    def blocked(message):
        sends.append(message)
        started.set()
        release.wait(timeout=5)

    monkeypatch.setattr(email_service, "_send_smtp", blocked)
    try:
        assert queue.submit(EmailMessage()) and started.wait(timeout=2)
        assert queue.submit(EmailMessage())
        queue.shutdown(timeout=0.01)
        assert "dropped=1 in_flight=1" in caplog.text
    finally:
        release.set()
        queue.shutdown()
    assert len(sends) == 1
