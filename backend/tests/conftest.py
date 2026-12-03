import os
import tempfile

# Окружение задаётся до импорта приложения.
_db = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{tempfile.mkdtemp()}/test.db"
os.environ.update(DATABASE_URL=_db, SECRET_KEY="test-only-secret-key-0123456789abcdef0123456789",
                  ENVIRONMENT="test", CORS_ORIGINS="http://testserver", TRUST_PROXY="false")

import pytest
from fastapi.testclient import TestClient

from app.core.database import get_engine, get_sessionmaker
from app.main import app
from app.models import Base
from app.services import auth

PASSWORD = "Correct-Horse-42"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(get_engine())
    Base.metadata.create_all(get_engine())
    yield


@pytest.fixture
def db():
    with get_sessionmaker()() as session:
        yield session


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def make_user(db, client):
    def make(role: str = "ANALYST", name: str | None = None):
        name = name or role.lower()
        user = auth.create_user(db, f"{name}@example.com", name, PASSWORD, role=role)
        db.commit()
        response = client.post("/api/auth/login", json={"email": user.email, "password": PASSWORD})
        assert response.status_code == 200, response.text
        client.cookies.clear()
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    return make


SITE = {
    "name": "Тестовый объект", "region": "Карагандинская область", "city": "Балхаш",
    "waste_type": "Флотационные хвосты", "mass_t": 1000, "sulfides_present": "yes",
    "mineralogy": ["pyrite", "sphalerite", "chalcopyrite"],
    "analysis": {"measured_at": "2025-05-01", "source_name": "Лаборатория тест", "source_type": "laboratory",
                 "ph": 2.5, "fe_mg_kg": 50000, "cu_mg_kg": 2000, "zn_mg_kg": 5000, "pb_mg_kg": 800,
                 "cd_mg_kg": 20, "as_mg_kg": 300, "sulfide_sulfur_pct": 4, "moisture_pct": 10},
}


def sim_input(**over):
    base = {
        "material_mass_t": 1000, "mass_basis": "wet", "waste_type": "Флотационные хвосты",
        "mineralogy": ["pyrite", "sphalerite", "chalcopyrite"], "sulfides_present": "yes",
        "chemistry": {"ph": 2.5, "Fe": 50000, "Cu": 2000, "Zn": 5000, "Pb": 800, "Cd": 20, "As": 300,
                      "sulfide_sulfur_pct": 4, "moisture_pct": 10},
        "duration_days": 180,
    }
    return base | over


@pytest.fixture
def analyst(make_user):
    return make_user("ANALYST")


@pytest.fixture
def site(client, analyst):
    response = client.post("/api/sites", json=SITE, headers=analyst)
    assert response.status_code == 201, response.text
    return response.json()
