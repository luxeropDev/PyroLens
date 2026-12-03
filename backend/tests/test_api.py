import copy
import io

import pytest
from pypdf import PdfReader
from sqlalchemy import select

from app.models import AuditLog, Simulation, User
from app.seed.demo import seed_demo

from .conftest import SITE, sim_input


def run_sim(client, headers, site, **over):
    body = {"site_id": site["id"], "analysis_id": site["latest_analysis"]["id"], "input": sim_input(**over)}
    return client.post("/api/simulations/run", json=body, headers=headers)


def test_rbac(client, make_user, analyst, site):
    viewer = make_user("VIEWER")
    other = make_user("ANALYST", "other")
    admin = make_user("ADMIN")
    assert client.get("/api/sites").status_code == 401
    assert client.post("/api/sites", json=SITE, headers=viewer).status_code == 403
    assert run_sim(client, viewer, site).status_code == 403
    assert client.get(f"/api/sites/{site['id']}", headers=viewer).status_code == 404  # не опубликован
    assert client.delete(f"/api/sites/{site['id']}", headers=other).status_code == 403
    assert client.get("/api/admin/users", headers=analyst).status_code == 403
    users = client.get("/api/admin/users", headers=admin).json()
    target = next(u for u in users if u["username"] == "viewer")
    assert client.put(f"/api/admin/users/{target['id']}/role", json={"role": "ANALYST"}, headers=admin).status_code == 200
    assert client.post("/api/sites", json=SITE, headers=viewer).status_code == 201  # роль действует сразу
    me = next(u for u in users if u["username"] == "admin")
    assert client.put(f"/api/admin/users/{me['id']}/role", json={"role": "VIEWER"}, headers=admin).status_code == 409


def test_viewer_sees_only_published(client, make_user, analyst, site):
    viewer = make_user("VIEWER")
    sim = run_sim(client, analyst, site).json()
    assert client.get("/api/simulations", headers=viewer).json()["total"] == 0
    assert client.patch(f"/api/simulations/{sim['id']}/publish", json={"is_published": True}, headers=analyst).status_code == 409
    update = {k: v for k, v in SITE.items() if k != "analysis"} | {"is_published": True}
    assert client.put(f"/api/sites/{site['id']}", json=update, headers=analyst).status_code == 200
    client.patch(f"/api/simulations/{sim['id']}/publish", json={"is_published": True}, headers=analyst)
    assert client.get("/api/simulations", headers=viewer).json()["total"] == 1
    assert client.get(f"/api/simulations/{sim['id']}", headers=viewer).status_code == 200
    assert client.delete(f"/api/simulations/{sim['id']}", headers=viewer).status_code == 403
    client.put(f"/api/sites/{site['id']}", json=update | {"is_published": False}, headers=analyst)
    assert client.get("/api/simulations", headers=viewer).json()["total"] == 0


def test_site_crud_search_sort(client, analyst, site):
    listing = client.get("/api/sites", params={"search": "естов", "sort": "cu", "order": "desc"}, headers=analyst).json()
    assert listing["total"] == 1
    assert listing["items"][0]["latest_analysis"]["total_metals_mg_kg"] == 58120
    assert client.get("/api/sites", params={"search": "%"}, headers=analyst).json()["total"] == 0
    update = {k: v for k, v in SITE.items() if k != "analysis"} | {"mass_t": 2000}
    assert client.put(f"/api/sites/{site['id']}", json=update, headers=analyst).json()["mass_t"] == 2000
    assert client.delete(f"/api/sites/{site['id']}", headers=analyst).status_code == 204
    assert client.get(f"/api/sites/{site['id']}", headers=analyst).status_code == 404


@pytest.mark.parametrize("patch", [
    {"cu_mg_kg": -1}, {"ph": 15}, {"fe_mg_kg": 2_000_000}, {"measured_at": "2999-01-01"},
    {"source_name": ""}, {"cu_mg_l": 5},
])
def test_chemistry_validation(client, analyst, site, patch):
    body = SITE["analysis"] | patch
    assert client.post(f"/api/sites/{site['id']}/analyses", json=body, headers=analyst).status_code == 422


def test_analysis_added_and_only_admin_verifies(client, analyst, make_user, site):
    body = SITE["analysis"] | {"measured_at": "2025-06-01", "cu_mg_kg": 999}
    created = client.post(f"/api/sites/{site['id']}/analyses", json=body, headers=analyst)
    assert created.status_code == 201
    assert len(client.get(f"/api/sites/{site['id']}/analyses", headers=analyst).json()) == 2
    url = f"/api/analyses/{created.json()['id']}/verification"
    assert client.put(url, json={"status": "verified"}, headers=analyst).status_code == 403
    assert client.put(url, json={"status": "verified"}, headers=make_user("ADMIN")).status_code == 200


def test_real_coordinates_require_source(client, analyst):
    body = copy.deepcopy(SITE) | {"latitude": 46.8, "longitude": 75.0}
    assert client.post("/api/sites", json=body, headers=analyst).status_code == 422


def test_simulation_persisted_and_flags_set_by_server(client, analyst, site, db):
    response = run_sim(client, analyst, site, data_verified=True)
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["input"]["data_verified"] is False  # анализ не верифицирован
    stored = db.scalars(select(Simulation)).one()
    assert len(stored.results) == 4
    again = client.get(f"/api/simulations/{body['id']}", headers=analyst).json()
    assert again["output"] == body["output"]
    assert body["output"]["dry_mass_t"] == 900
    assert db.scalar(select(AuditLog.id).where(AuditLog.action == "simulation.run"))


def test_simulation_handles_missing_data(client, analyst, site):
    body = {"site_id": site["id"], "input": sim_input(mineralogy=[], sulfides_present="unknown", chemistry={})}
    response = client.post("/api/simulations/run", json=body, headers=analyst)
    assert response.status_code == 201, response.text
    assert response.json()["suitability"] == "insufficient_data"


def test_analytics_computed_from_database(client, analyst, site):
    empty = client.get("/api/analytics/overview", headers=analyst).json()
    assert empty["simulations_count"] == 0 and empty["sites_count"] == 1
    run_sim(client, analyst, site, recovery_efficiency={"low": 0.5, "high": 0.5, "source": "тест"})
    data = client.get("/api/analytics/overview", headers=analyst).json()
    assert data["simulations_count"] == 1 and data["elevated_risk_count"] == 1
    assert next(a for a in data["mean_concentrations"] if a["metal"] == "Cu")["mean_mg_kg"] == 2000
    assert 0 < data["recovery_potential"]["high_t"] <= (2000 + 5000) * 900 / 1e6
    for name in ("metals", "risks", "scenarios"):
        assert client.get(f"/api/analytics/{name}", params={"metal": "Cu"}, headers=analyst).status_code == 200
    comparison = client.get("/api/analytics/scenarios", headers=analyst).json()["comparison"]
    assert [c["scenario"] for c in comparison] == ["baseline", "bioleaching", "mycoremediation", "combined"]
    filtered = client.get("/api/analytics/metals", params={"region": "нет"}, headers=analyst).json()
    assert filtered["by_site"] == []


def test_report_pdf_and_csv(client, analyst, site):
    sim = run_sim(client, analyst, site, concentration_rsd_pct=5).json()
    report = client.post("/api/reports/generate", json={"simulation_id": sim["id"]}, headers=analyst)
    assert report.status_code == 201, report.text
    rid = report.json()["id"]
    pdf = client.get(f"/api/reports/{rid}/download", params={"format": "pdf"}, headers=analyst)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    text = "".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf.content)).pages)
    for needle in (report.json()["number"], "Материальный баланс", "Ограничения модели", "mm-screening"):
        assert needle in text
    csv = client.get(f"/api/reports/{rid}/download", params={"format": "csv"}, headers=analyst)
    assert "Материальный баланс" in csv.content.decode("utf-8-sig")
    assert client.get(f"/api/reports/{rid}", headers=analyst).json()["snapshot"]["site"]["name"] == SITE["name"]


def test_csv_import_all_or_nothing_and_export(client, analyst):
    header = "name,region,waste_type,mass_t,measured_at,source_name,source_type,cu_mg_kg\n"
    good = header + "=HYPERLINK(1),Регион,Хвосты,10,2025-01-01,Лаб,laboratory,100\n"
    bad = good + "Второй,Регион,Хвосты,-5,2025-01-01,Лаб,laboratory,100\n"

    def upload(text, **params):
        return client.post("/api/sites/import", files={"file": ("a.csv", text.encode(), "text/csv")},
                           params=params, headers=analyst)

    failed = upload(bad)
    assert failed.status_code == 422 and "строка 3" in failed.json()["error"]["details"][0]["field"]
    assert client.get("/api/sites", headers=analyst).json()["total"] == 0
    assert upload(good, dry_run=True).json()["sites_created"] == 1
    assert client.get("/api/sites", headers=analyst).json()["total"] == 0
    assert upload(good).status_code == 200
    exported = client.get("/api/sites/export", headers=analyst).content.decode("utf-8-sig")
    assert "'=HYPERLINK(1)" in exported
    assert upload("name,region,waste_type,mass_t,cu_mg_l\n").status_code == 422


def test_regulatory_reference_is_admin_managed(client, make_user, analyst, site):
    body = {"category": "regulatory_reference", "name": "Тестовый норматив", "metal": "Pb", "value": 100,
            "source": "тестовый источник, не норматив", "effective_date": "2025-01-01"}
    assert client.post("/api/admin/parameters", json=body, headers=analyst).status_code == 403
    assert client.post("/api/admin/parameters", json=body, headers=make_user("ADMIN")).status_code == 201
    risk = client.get(f"/api/sites/{site['id']}/risk", headers=analyst).json()
    lead = next(m for m in risk["metals"] if m["metal"] == "Pb")
    assert lead["regulatory"][0]["exceeded"] is True


def test_demo_seed(db):
    assert "Загружено" in seed_demo(db)
    assert "уже" in seed_demo(db)
    sims = list(db.scalars(select(Simulation)))
    assert len(sims) >= 5 and all(s.is_synthetic for s in sims)
    demo = db.scalars(select(User)).one()
    assert not demo.is_active and demo.password_hash.startswith("$argon2id$")
