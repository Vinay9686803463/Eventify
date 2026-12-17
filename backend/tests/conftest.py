import os

# Configure the application before importing it. These values are only for
# SQLite and socket-only disposable PostgreSQL; no Neon database is touched.
os.environ["DATABASE_URL"] = "sqlite+pysqlite:///:memory:"
os.environ["EVENTIFY_JWT_SECRET"] = "eventify-test-secret-key-0123456789abcdef"
os.environ["EVENTIFY_QR_SECRET"] = "eventify-test-qr-key-0123456789abcdef"
os.environ["FRONTEND_URL"] = "http://localhost:5173"
os.environ["FRONTEND_BASE_URL"] = ""
# Never inherit an operator's relay or credentials from backend/.env.
os.environ.update(
    EMAIL_PROVIDER="none",
    SMTP_HOST="smtp.example.test",
    SMTP_PORT="587",
    SMTP_USE_TLS="true",
    SMTP_USE_SSL="false",
    SMTP_USERNAME="",
    SMTP_PASSWORD="",
    SMTP_FROM_EMAIL="no-reply@example.com",
    SMTP_FROM_NAME="Eventify",
    EMAIL_FROM_NAME="",
    EMAIL_FROM_ADDRESS="",
    EMAIL_REPLY_TO="",
)
os.environ["AUTH_RATE_LIMIT_ENABLED"] = "false"
os.environ["API_RATE_LIMIT_ENABLED"] = "false"
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"
os.environ["REFRESH_TOKEN_EXPIRE_DAYS"] = "7"
os.environ["CORS_ORIGINS"] = ""
os.environ["TRUSTED_PROXIES"] = ""
os.environ["APP_ENV"] = "test"
os.environ["DEBUG"] = "false"
os.environ["JWT_ALGORITHM"] = "HS256"
os.environ["QR_CHECKIN_EARLY_MINUTES"] = "120"
os.environ["QR_CHECKIN_LATE_MINUTES"] = "180"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - register models on Base.metadata
from app.db.base import Base
from app.db.session import get_db
from main import app


def pytest_addoption(parser):
    parser.addoption(
        "--api-coverage",
        action="store_true",
        help="Require a successful test response for every documented API operation",
    )


def pytest_configure(config):
    if not config.getoption("--api-coverage"):
        return
    config.api_successes = set()

    @app.middleware("http")
    async def record_operation(request, call_next):
        response = await call_next(request)
        route = request.scope.get("route")
        if route and 200 <= response.status_code < 300:
            # Included FastAPI routers expose their own template, without the mount.
            path = route.path_format
            if request.url.path.startswith("/api/v1/") and not path.startswith(
                "/api/v1/"
            ):
                path = "/api/v1" + path
            config.api_successes.add((request.method.lower(), path))
        return response


def pytest_sessionfinish(session, exitstatus):
    config = session.config
    if not config.getoption("--api-coverage"):
        return
    expected = {
        (method, path)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    }
    missing = expected - config.api_successes
    reporter = config.pluginmanager.get_plugin("terminalreporter")
    reporter.write_line(
        f"OpenAPI 2xx coverage: {len(expected) - len(missing)}/{len(expected)}"
    )
    for method, path in sorted(missing):
        reporter.write_line(f"No success: {method.upper()} {path}")
    if missing and not exitstatus:
        session.exitstatus = pytest.ExitCode.TESTS_FAILED


@pytest.fixture()
def db_engine():
    engine = create_engine(
        "sqlite+pysqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    yield engine

    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def db_session(db_engine):
    testing_session = sessionmaker(
        bind=db_engine,
        autoflush=False,
        expire_on_commit=False,
    )

    with testing_session() as session:
        yield session
        session.rollback()


@pytest.fixture()
def client(db_session):
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture()
def register(client):
    def _register(
        email: str = "customer@example.com",
        password: str = "StrongPassword123",
        full_name: str = "Customer User",
    ):
        return client.post(
            "/api/v1/auth/register",
            json={
                "full_name": full_name,
                "email": email,
                "password": password,
            },
        )

    return _register


@pytest.fixture()
def login(client):
    def _login(
        email: str = "customer@example.com",
        password: str = "StrongPassword123",
    ):
        return client.post(
            "/api/v1/auth/login",
            json={"email": email, "password": password},
        )

    return _login
