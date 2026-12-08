"""Reusable OpenAPI response declarations for consistent error documentation."""

from app.schemas.errors import ErrorResponse, ValidationErrorResponse

BAD_REQUEST = {
    400: {
        "model": ErrorResponse,
        "description": "The request could not be processed",
    }
}
UNAUTHORIZED = {
    401: {
        "model": ErrorResponse,
        "description": "Missing, invalid or expired credentials",
    }
}
FORBIDDEN = {
    403: {
        "model": ErrorResponse,
        "description": "Authenticated but insufficient permissions",
    }
}
NOT_FOUND = {
    404: {
        "model": ErrorResponse,
        "description": "The requested resource was not found",
    }
}
CONFLICT = {
    409: {
        "model": ErrorResponse,
        "description": "The request conflicts with existing data",
    }
}
VALIDATION = {
    422: {
        "model": ValidationErrorResponse,
        "description": "Request validation failed",
    }
}
RATE_LIMITED = {
    429: {
        "model": ErrorResponse,
        "description": "Too many requests",
    }
}


def merge(*groups: dict) -> dict:
    """Merge response dictionaries, later groups overriding earlier keys."""
    merged: dict = {}

    for group in groups:
        merged.update(group)

    return merged
