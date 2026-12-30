from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import security
from app.appearance import DEFAULT_TIMEZONE
from app.db import get_db, init_db
from app.main import app

ADMIN = {"name": "Ana Exemplo", "email": "ana@example.com", "password": "senha-de-teste-1"}


def today() -> date:
    """O dia no fuso do app, que e o que ele usa. O da maquina de teste pode ja ter virado."""
    return datetime.now(ZoneInfo(DEFAULT_TIMEZONE)).date()


@pytest.fixture
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    init_db(engine)
    return engine


@pytest.fixture
def client(engine):
    Session = sessionmaker(bind=engine, expire_on_commit=False)

    def override():
        with Session() as session:
            yield session

    app.dependency_overrides[get_db] = override
    security.clear_failures()
    # Sem "with": o lifespan abriria o banco de verdade
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def admin(client):
    assert client.post("/api/auth/setup", json=ADMIN).status_code == 201
    return client
