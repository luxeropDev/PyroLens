import uuid
from typing import Literal

from fastapi import APIRouter, File, Query, Response, UploadFile
from pydantic import BaseModel

from ..repositories import sites as repo
from ..schemas.site import AnalysisIn, AnalysisOut, SiteCreate, SiteList, SiteOut, SiteUpdate, Verification
from ..services import csv_io, sites as service
from .deps import DB, Admin, CurrentUser, Editor

router = APIRouter(tags=["sites"])
SortKey = Literal["name", "region", "mass_t", "ph", "total_metals", "measured_at", "risk",
                  "fe", "cu", "zn", "pb", "cd", "as"]
RISK_ORDER = {"insufficient": 0, "low": 1, "moderate": 2, "elevated": 3}


def _sort_value(site: SiteOut, key: str):
    if key in ("name", "region"):
        return getattr(site, key).lower()
    if key == "mass_t":
        return site.mass_t
    if key == "risk":
        return RISK_ORDER[site.risk_category]
    a = site.latest_analysis
    if a is None:
        return None
    if key == "total_metals":
        return a.total_metals_mg_kg
    if key in ("ph", "measured_at"):
        return getattr(a, key)
    return getattr(a, f"{key}_mg_kg")


def _query(db, user, search, region, waste_type, verification, risk, synthetic) -> list[SiteOut]:
    items = [service.site_out(s, user) for s in repo.list_sites(db, user, search, region, waste_type)]
    if verification:
        items = [i for i in items if i.latest_analysis and i.latest_analysis.verification_status == verification]
    if risk:
        items = [i for i in items if i.risk_category == risk]
    if synthetic is not None:
        items = [i for i in items if i.is_synthetic == synthetic]
    return items


@router.get("/sites", response_model=SiteList)
def list_sites(db: DB, user: CurrentUser, search: str | None = Query(None, max_length=100),
               region: str | None = None, waste_type: str | None = None,
               verification: Verification | None = None,
               risk: Literal["low", "moderate", "elevated", "insufficient"] | None = None,
               synthetic: bool | None = None, sort: SortKey = "name", order: Literal["asc", "desc"] = "asc",
               limit: int = Query(200, ge=1, le=1000), offset: int = Query(0, ge=0)):
    items = _query(db, user, search, region, waste_type, verification, risk, synthetic)
    present = [i for i in items if _sort_value(i, sort) is not None]
    absent = [i for i in items if _sort_value(i, sort) is None]
    present.sort(key=lambda i: _sort_value(i, sort), reverse=order == "desc")
    everything = repo.list_sites(db, user)
    return SiteList(items=(present + absent)[offset:offset + limit], total=len(items),
                    regions=sorted({s.region for s in everything}),
                    waste_types=sorted({s.waste_type for s in everything}))


@router.get("/sites/geojson")
def geojson(db: DB, user: CurrentUser):
    features = []
    for s in (service.site_out(x, user) for x in repo.list_sites(db, user)):
        if s.latitude is None:
            continue
        features.append({
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": [s.longitude, s.latitude]},
            "properties": {"id": str(s.id), "name": s.name, "region": s.region, "city": s.city,
                           "waste_type": s.waste_type, "mass_t": s.mass_t, "risk": s.risk_category,
                           "risk_label": s.risk_label, "synthetic": s.is_synthetic,
                           "coordinate_source": s.coordinate_source,
                           "measured_at": s.latest_analysis.measured_at.isoformat() if s.latest_analysis else None},
        })
    return {"type": "FeatureCollection", "features": features}


@router.get("/sites/export")
def export(db: DB, user: CurrentUser):
    return Response(csv_io.export_sites(repo.list_sites(db, user)), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": 'attachment; filename="mycomine_sites.csv"'})


@router.post("/sites/import")
def import_csv(db: DB, user: Editor, file: UploadFile = File(...), dry_run: bool = False):
    return csv_io.import_sites(db, user, file.file.read(csv_io.MAX_BYTES + 1), dry_run)


@router.post("/sites", response_model=SiteOut, status_code=201)
def create_site(data: SiteCreate, db: DB, user: Editor):
    return service.site_out(service.create_site(db, user, data), user)


@router.get("/sites/{site_id}", response_model=SiteOut)
def get_site(site_id: uuid.UUID, db: DB, user: CurrentUser):
    return service.site_out(service.require_site(db, user, site_id), user)


@router.put("/sites/{site_id}", response_model=SiteOut)
def update_site(site_id: uuid.UUID, data: SiteUpdate, db: DB, user: Editor):
    return service.site_out(service.update_site(db, user, site_id, data), user)


@router.delete("/sites/{site_id}", status_code=204)
def delete_site(site_id: uuid.UUID, db: DB, user: Editor):
    service.delete_site(db, user, site_id)
    return Response(status_code=204)


@router.get("/sites/{site_id}/risk")
def site_risk(site_id: uuid.UUID, db: DB, user: CurrentUser):
    from ..scientific_engine.risk import assess_environmental_risk
    from ..services.simulations import regulatory_references

    site = service.require_site(db, user, site_id)
    return assess_environmental_risk(service.concentrations(service.latest_analysis(site)),
                                     regulatory_references(db))


@router.get("/sites/{site_id}/analyses", response_model=list[AnalysisOut])
def list_analyses(site_id: uuid.UUID, db: DB, user: CurrentUser):
    return [service.analysis_out(a) for a in service.require_site(db, user, site_id).analyses]


@router.post("/sites/{site_id}/analyses", response_model=AnalysisOut, status_code=201)
def add_analysis(site_id: uuid.UUID, data: AnalysisIn, db: DB, user: Editor):
    return service.analysis_out(service.add_analysis(db, user, site_id, data))


class VerificationIn(BaseModel):
    status: Verification


@router.put("/analyses/{analysis_id}/verification", response_model=AnalysisOut)
def verify(analysis_id: uuid.UUID, data: VerificationIn, db: DB, user: Admin):
    return service.analysis_out(service.set_verification(db, user, analysis_id, data.status))


@router.delete("/analyses/{analysis_id}", status_code=204)
def delete_analysis(analysis_id: uuid.UUID, db: DB, user: Editor):
    service.delete_analysis(db, user, analysis_id)
    return Response(status_code=204)
