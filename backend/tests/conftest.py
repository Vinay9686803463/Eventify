import os

# Configure the application before importing it. These values are only for
# the isolated SQLite test suite; no Neon database is touched.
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

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401 - register models on Base.metadata
from app.db.base import Base
from app.db.session import get_db
from main import app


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
