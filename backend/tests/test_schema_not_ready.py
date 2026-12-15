from fastapi.testclient import TestClient
from sqlalchemy.exc import ProgrammingError

from app.db.session import get_db
from main import create_app


def _make_client_raising(exc: Exception) -> TestClient:
    app = create_app()

    def broken_db():
        class BrokenSession:
            def scalar(self, *args, **kwargs):
                raise exc

            def scalars(self, *args, **kwargs):
                raise exc

            def execute(self, *args, **kwargs):
                raise exc

            def commit(self):
                pass

            def rollback(self):
                pass

            def close(self):
                pass

        yield BrokenSession()

    app.dependency_overrides[get_db] = broken_db
    return TestClient(app, raise_server_exceptions=False)


def test_events_returns_503_when_schema_not_ready():
    exc = ProgrammingError(
        "SELECT 1",
        {},
        Exception('relation "events" does not exist'),
    )
    client = _make_client_raising(exc)

    response = client.get("/api/v1/events")

    assert response.status_code == 503
    assert response.json()["code"] == "database_schema_not_ready"
    assert "migrations" in response.json()["detail"].lower()


def test_categories_returns_503_when_schema_not_ready():
    exc = ProgrammingError(
        "SELECT 1",
        {},
        Exception('relation "categories" does not exist'),
    )
    client = _make_client_raising(exc)

    response = client.get("/api/v1/categories")

    assert response.status_code == 503
    assert response.json()["code"] == "database_schema_not_ready"
