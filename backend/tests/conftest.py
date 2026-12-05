import pytest
from fastapi.testclient import TestClient

from app.db import create_db_and_tables, get_session, locked_session, make_engine
from app.main import app


@pytest.fixture
def engine():
    # A brand-new in-memory database per test, so nothing leaks between tests.
    engine = make_engine("sqlite://")
    create_db_and_tables(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def client(engine):
    def session_override():
        with locked_session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = session_override
    # Deliberately not `with TestClient(app)`: that runs the lifespan, which
    # would create (and later seed) the app's own global database.
    yield TestClient(app)
    app.dependency_overrides.clear()
