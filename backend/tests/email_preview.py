"""Loopback-only Playwright API, backed by disposable Unix-socket PostgreSQL.

Run as `python -m tests.email_preview` (see docs/EMAIL_SETUP.md). This helper
never uses the configured application database, JWT/QR keys or SMTP transport.
"""

import json
import os
import re
import secrets
from pathlib import Path
from urllib.parse import urlsplit

import uvicorn
from sqlalchemy import URL, text


def main():
    base = os.environ["E2E_BASE_URL"]
    api = urlsplit(os.environ["E2E_API_URL"])
    if api.hostname != "127.0.0.1" or not api.port or api.path != "/api/v1":
        raise ValueError("Use a loopback API URL with a port and /api/v1")
    if urlsplit(base).hostname != "127.0.0.1":
        raise ValueError("Use a loopback frontend")
    socket_dir = Path(os.environ["E2E_PG_SOCKET"]).resolve(strict=True)
    port = int(os.environ["E2E_PG_PORT"])
    if not (socket_dir / f".s.PGSQL.{port}").is_socket():
        raise ValueError("Missing disposable PostgreSQL socket")
    mail_dir = Path(os.environ["E2E_MAIL_DIR"]).resolve()
    mail_dir.mkdir(mode=0o700)
    db_url = URL.create(
        "postgresql+psycopg",
        username="postgres",
        database="eventify_email_test",
        query={"host": str(socket_dir), "port": str(port)},
    )
    os.environ.update(
        APP_ENV="test",
        DATABASE_URL=str(db_url),
        EVENTIFY_JWT_SECRET=secrets.token_hex(32),
        EVENTIFY_QR_SECRET=secrets.token_hex(32),
        FRONTEND_URL=base,
        FRONTEND_BASE_URL=base,
        CORS_ORIGINS="",
        DEBUG="false",
        EMAIL_PROVIDER="none",
        SMTP_USERNAME="",
        SMTP_PASSWORD="",
        SMTP_HOST="smtp.invalid",
        SMTP_PORT="587",
        SMTP_USE_TLS="true",
        SMTP_USE_SSL="false",
        SMTP_FROM_EMAIL="no-reply@example.com",
        EMAIL_FROM_ADDRESS="",
        EMAIL_REPLY_TO="",
        EMAIL_FROM_NAME="Eventify",
        AUTH_RATE_LIMIT_ENABLED="true",
        AUTH_RATE_LIMIT_ATTEMPTS="100",
    )
    from app.core.config import settings
    from app.db.base import Base
    from app.db.session import engine
    from app.services import email_service
    from main import app

    with engine.connect() as db:
        if (
            not db.scalar(text("SELECT inet_server_addr() IS NULL"))
            or db.scalar(text("SELECT current_database()")) != "eventify_email_test"
            or db.scalar(text("SHOW unix_socket_directories")) != str(socket_dir)
            or db.scalar(text("SHOW listen_addresses"))
        ):
            raise RuntimeError("Refusing to use a shared database")
    Base.metadata.create_all(engine)

    def capture(message):
        # Only pass links for the generated test accounts to Playwright.
        # No SMTP, full message files, logs or test-only token HTTP routes.
        match = re.fullmatch(r"(mail-[a-f0-9]+)@example\.com", str(message["To"]))
        if not match:
            return
        plain = message.get_body(("plain",)).get_content()
        url = re.search(r"https?://\S+", plain)[0]
        if (
            not url.startswith(base + "/")
            or url not in message.get_body(("html",)).get_content()
        ):
            raise ValueError("Plain text and HTML links must match")
        with (mail_dir / f"{match[1]}.jsonl").open("a") as file:
            file.write(json.dumps(url) + "\n")

    email_service._send_smtp = capture
    settings.email_provider = "smtp"
    app.title = "Eventify isolated mail preview"
    uvicorn.run(
        app, host=api.hostname, port=api.port, access_log=False, proxy_headers=False
    )


if __name__ == "__main__":
    main()
