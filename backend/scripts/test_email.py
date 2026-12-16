"""Eventify SMTP diagnostic / one-shot test email script.

Safe by default:
- No email is sent unless --send is provided.
- --send requires an explicit --to recipient.
- Sends at most ONE message per invocation.
- Never prints secrets (passwords, JWT/QR secrets, DB URL).

Usage:
  # Show config status (no secrets)
  python scripts/test_email.py --check

  # Test SMTP connectivity + TLS + authentication (no email sent)
  python scripts/test_email.py --connect

  # Send ONE real test email (requires explicit approval/intent)
  python scripts/test_email.py --send --to you@example.com
"""

from __future__ import annotations

import argparse
import socket
import sys
from pathlib import Path

# Ensure backend/ is importable when run from repo root or backend/.
BACKEND = Path(__file__).resolve().parents[1]
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Eventify SMTP diagnostic / test email", allow_abbrev=False
    )
    g = parser.add_mutually_exclusive_group(required=True)
    g.add_argument(
        "--check",
        action="store_true",
        help="Validate config presence (no secrets)",
    )
    g.add_argument(
        "--connect",
        action="store_true",
        help="Test DNS/TCP/TLS/auth (no email sent)",
    )
    g.add_argument(
        "--send",
        action="store_true",
        help="Send ONE real test email (requires --to)",
    )
    parser.add_argument("--to", action="append", help="One approved recipient")
    args, unknown = parser.parse_known_args(argv)
    if unknown:
        parser.error("Unexpected arguments. See --help.")
    if (args.send and len(args.to or []) != 1) or (args.to and not args.send):
        parser.error("Use --send with exactly one --to mailbox.")

    from pydantic import ValidationError

    try:
        from app.core.config import settings
        from app.services import smtp
        from app.services.email_service import send_test_email
        from app.utils.email import mailbox
    except ValidationError as exc:
        for error in exc.errors(include_input=False):
            print("Invalid setting:", error["loc"][0])
        return 1

    if args.send:
        try:
            recipient = mailbox(args.to[0])
        except ValueError:
            print("Invalid recipient. Specify one mailbox without a display name.")
            return 2
    print("Gmail SMTP:", settings.gmail_smtp, "Port:", settings.smtp_port)
    print("STARTTLS:", settings.smtp_use_tls, "Implicit TLS:", settings.smtp_use_ssl)
    print(
        "Username set:",
        bool(settings.smtp_username),
        "Password set:",
        bool(settings.smtp_password),
    )
    print(
        "Sender set:",
        bool(settings.resolved_from_email),
        "Reply-To set:",
        bool(settings.email_reply_to),
    )
    print("Sender name is Eventify:", settings.resolved_from_name == "Eventify")
    print("HTTPS frontend:", settings.resolved_frontend_url.startswith("https://"))
    errors = settings.email_configuration_errors()
    if errors:
        for error in errors:
            print(error)
        print("Configuration incomplete. No authentication or send attempted.")
        return 1
    print("Configuration: OK (credentials not verified by this check)")
    if args.check:
        return 0
    try:
        if args.connect:
            socket.getaddrinfo(
                settings.smtp_host, settings.smtp_port, type=socket.SOCK_STREAM
            )
            print("DNS: OK")
            with smtp.connection(report=print) as server:
                if server.noop()[0] != 250:
                    print("SMTP NOOP failed.")
                    return 3
            print("Connection closed. No message sent.")
        else:
            send_test_email(to_email=recipient)
            print("SMTP accepted one message. Inbox delivery is unconfirmed.")
    except Exception as exc:
        print("SMTP check failed:", smtp.failure_reason(exc))
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
