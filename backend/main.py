from contextlib import asynccontextmanager

from anyio import to_thread
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.db.session import dispose_engine
from app.services import email_service


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifecycle hooks."""
    email_service.start_delivery()
    try:
        yield
    finally:
        await to_thread.run_sync(email_service.outbox.shutdown)
        dispose_engine()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        description="Event Management System",
        version=settings.app_version,
        debug=settings.debug,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept", "Origin"],
        expose_headers=["WWW-Authenticate"],
        max_age=600,
    )

    register_exception_handlers(app)

    @app.middleware("http")
    async def add_security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault(
            "Referrer-Policy", "strict-origin-when-cross-origin"
        )
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(self), microphone=(), geolocation=()",
        )
        response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
        response.headers.setdefault("Cross-Origin-Resource-Policy", "same-site")
        # HTML is never served by this API; keep responses non-cacheable by default.
        response.headers.setdefault("Cache-Control", "no-store")
        if request.url.scheme == "https" or settings.app_env == "production":
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response

    app.include_router(api_router, prefix="/api/v1")

    @app.get("/", tags=["Health"])
    def home():
        return {
            "message": "Welcome to Eventify API",
            "status": "running",
        }

    # Kept for backwards compatibility with the existing health check.
    @app.get("/api/health", tags=["Health"])
    def legacy_health():
        return {"status": "healthy"}

    return app


app = create_app()
