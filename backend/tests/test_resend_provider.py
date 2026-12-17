import httpx

from app.core.config import settings
from app.services import email_service


class _Resp:
    def __init__(self, status_code=200, payload=None, text="ok"):
        self.status_code = status_code
        self._payload = payload or {"id": "re_test_123"}
        self.text = text

    def raise_for_status(self):
        if self.status_code >= 400:
            req = httpx.Request("POST", "https://api.resend.com/emails")
            resp = httpx.Response(self.status_code, request=req, text=self.text)
            raise httpx.HTTPStatusError("error", request=req, response=resp)

    def json(self):
        return self._payload


def test_resend_provider_sends_payload_and_succeeds(monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "smtp_from_email", "sender@example.com")
    monkeypatch.setattr(settings, "smtp_username", None)
    monkeypatch.setattr(settings, "smtp_password", None)
    monkeypatch.setattr(settings, "smtp_host", None)

    captured = {}

    def fake_post(url, headers=None, json=None, timeout=None):
        captured["url"] = url
        captured["headers"] = headers
        captured["json"] = json
        captured["timeout"] = timeout
        return _Resp()

    monkeypatch.setattr(httpx, "post", fake_post)

    class U:
        email = "user@example.com"
        full_name = "Test User"

    assert email_service.send_welcome_email(user=U()) is True
    assert captured["url"] == "https://api.resend.com/emails"
    assert captured["headers"]["Authorization"] == "Bearer re_test_key"
    assert captured["json"]["to"] == ["user@example.com"]
    assert "Eventify" in captured["json"]["from"]
    assert captured["json"]["subject"]
    assert "<html" in captured["json"]["html"].lower()
    assert "Eventify" in captured["json"]["text"]
    assert captured["timeout"] == 15.0


def test_resend_provider_handles_http_error(monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "smtp_from_email", "sender@example.com")

    def fake_post(*a, **k):
        return _Resp(status_code=401, text="unauthorized")

    monkeypatch.setattr(httpx, "post", fake_post)

    class U:
        email = "user@example.com"
        full_name = "Test User"

    assert email_service.send_welcome_email(user=U()) is False


def test_resend_provider_handles_timeout(monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "smtp_from_email", "sender@example.com")

    def fake_post(*a, **k):
        raise httpx.ReadTimeout("timeout")

    monkeypatch.setattr(httpx, "post", fake_post)

    class U:
        email = "user@example.com"
        full_name = "Test User"

    assert email_service.send_welcome_email(user=U()) is False


def test_resend_config_validation(monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "")
    monkeypatch.setattr(settings, "smtp_from_email", "sender@example.com")
    assert email_service.is_configured() is False

    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    assert email_service.is_configured() is True


def test_resend_provider_reuses_message_id_as_idempotency_key(monkeypatch):
    monkeypatch.setattr(settings, "email_provider", "resend")
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key")
    monkeypatch.setattr(settings, "smtp_from_email", "sender@example.com")
    monkeypatch.setattr(settings, "smtp_username", None)
    monkeypatch.setattr(settings, "smtp_password", None)
    monkeypatch.setattr(settings, "smtp_host", None)

    captured = []

    def fake_post(url, headers=None, json=None, timeout=None):
        captured.append({"headers": dict(headers or {}), "json": dict(json or {})})
        return _Resp()

    monkeypatch.setattr(httpx, "post", fake_post)

    # Build one message and send it twice (simulates retry of same message).
    class U:
        email = "user@example.com"
        full_name = "Test User"

    # Use the internal builder to get the same message object.
    msg = email_service._build(
        to_email="user@example.com",
        first_name="Test",
        subject="s",
        heading="h",
        intro="i",
        button_label=None,
        button_url=None,
        footnote="f",
        text_intro="i",
    )
    from app.services.resend import send

    send(msg)
    send(msg)
    assert len(captured) == 2
    key1 = captured[0]["headers"].get("Idempotency-Key")
    key2 = captured[1]["headers"].get("Idempotency-Key")
    assert key1 and key1 == key2
    # Key is derived from Message-ID.
    msg_id = msg["Message-ID"].strip("<>")
    assert key1 == msg_id
