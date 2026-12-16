from email_validator import validate_email


def normalize_email(email: str) -> str:
    """Normalize an email address for storage and lookup."""
    return email.strip().lower()


def mailbox(value: str) -> str:
    """Accept one mailbox only, never a list, display name or extra header."""
    return validate_email(
        value, check_deliverability=False, allow_display_name=False
    ).normalized
