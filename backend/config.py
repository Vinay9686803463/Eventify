"""Backward-compatible configuration module.

Existing scripts (Alembic, diagnostics, deployment commands) import values
from this top-level module. The real configuration lives in
``app/core/config.py`` so there is a single validated source of truth.
"""

from app.core.config import BASE_DIR, settings

APP_NAME = settings.app_name
APP_VERSION = settings.app_version
DATABASE_URL = settings.database_url
FRONTEND_URL = settings.frontend_url

__all__ = [
    "APP_NAME",
    "APP_VERSION",
    "BASE_DIR",
    "DATABASE_URL",
    "FRONTEND_URL",
    "settings",
]
