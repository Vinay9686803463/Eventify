"""Vercel Python serverless entrypoint for the Eventify FastAPI app."""

import sys
from pathlib import Path

# Ensure the backend root (parent of api/) is importable on Vercel.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from main import app  # noqa: E402

__all__ = ["app"]
