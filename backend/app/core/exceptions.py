"""Centralised, non-leaky exception handling for the API."""

import logging
from collections.abc import Mapping
from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import ProgrammingError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.db_errors import is_schema_not_ready_error

logger = logging.getLogger(__name__)

_ERROR_CODES = {
    status.HTTP_400_BAD_REQUEST: "bad_request",
    status.HTTP_401_UNAUTHORIZED: "unauthorized",
    status.HTTP_403_FORBIDDEN: "forbidden",
    status.HTTP_404_NOT_FOUND: "not_found",
    status.HTTP_405_METHOD_NOT_ALLOWED: "method_not_allowed",
    status.HTTP_409_CONFLICT: "conflict",
    status.HTTP_422_UNPROCESSABLE_CONTENT: "validation_error",
    status.HTTP_429_TOO_MANY_REQUESTS: "rate_limited",
}


class AppError(Exception):
    """Base exception for expected application failures."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = status.HTTP_400_BAD_REQUEST,
        code: str = "bad_request",
        headers: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.headers = dict(headers) if headers else None


def _error_response(
    status_code: int,
    detail: str,
    code: str,
    *,
    headers: Mapping[str, str] | None = None,
    errors: list[dict[str, Any]] | None = None,
) -> JSONResponse:
    content: dict[str, Any] = {"detail": detail, "code": code}

    if errors is not None:
        content["errors"] = errors

    return JSONResponse(
        status_code=status_code,
        content=content,
        headers=dict(headers) if headers else None,
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(
        request: Request,
        exc: AppError,
    ) -> JSONResponse:
        return _error_response(
            exc.status_code,
            exc.message,
            exc.code,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request,
        exc: RequestValidationError,
    ) -> JSONResponse:
        # Only expose location/message/type; never echo user input back.
        errors = [
            {
                "loc": list(error.get("loc", ())),
                "msg": error.get("msg", "Invalid value"),
                "type": error.get("type", "value_error"),
            }
            for error in exc.errors()
        ]

        return _error_response(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Request validation failed",
            "validation_error",
            errors=errors,
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(
        request: Request,
        exc: StarletteHTTPException,
    ) -> JSONResponse:
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed"

        return _error_response(
            exc.status_code,
            detail,
            _ERROR_CODES.get(exc.status_code, "request_failed"),
            headers=exc.headers,
        )

    @app.exception_handler(ProgrammingError)
    async def handle_db_programming_error(
        request: Request,
        exc: ProgrammingError,
    ) -> JSONResponse:
        # Missing tables/columns usually means migrations have not been applied.
        if is_schema_not_ready_error(exc):
            logger.error(
                "Database schema not ready for %s %s "
                "(unapplied migrations or missing tables)",
                request.method,
                request.url.path,
            )
            return _error_response(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "Database schema is not ready. Apply pending migrations and try again.",
                "database_schema_not_ready",
            )

        logger.exception(
            "Database programming error on %s %s",
            request.method,
            request.url.path,
        )
        return _error_response(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Internal server error",
            "internal_error",
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(
        request: Request,
        exc: Exception,
    ) -> JSONResponse:
        if is_schema_not_ready_error(exc):
            logger.error(
                "Database schema not ready for %s %s",
                request.method,
                request.url.path,
            )
            return _error_response(
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "Database schema is not ready. Apply pending migrations and try again.",
                "database_schema_not_ready",
            )

        logger.exception(
            "Unhandled error on %s %s",
            request.method,
            request.url.path,
        )

        return _error_response(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            "Internal server error",
            "internal_error",
        )
