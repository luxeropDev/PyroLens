import uuid

from fastapi import APIRouter, Query, Response

from ..repositories import simulations as repo
from ..schemas.simulation import PublishIn, SimulationList, SimulationOut, SimulationRunIn
from ..scientific_engine.kinetics import ILLUSTRATIVE_LABEL, ILLUSTRATIVE_SETS
from ..services import simulations as service
from .deps import DB, CurrentUser, Editor

router = APIRouter(prefix="/simulations", tags=["simulations"])


@router.get("/options")
def options(user: CurrentUser):
    return {"label": ILLUSTRATIVE_LABEL,
            "illustrative_sets": [{"key": k, "k_low": v[0], "k_high": v[1], "name": v[2]}
                                  for k, v in ILLUSTRATIVE_SETS.items()]}


@router.post("/run", response_model=SimulationOut, status_code=201)
def run(data: SimulationRunIn, db: DB, user: Editor):
    return service.detail(service.run(db, user, data), user)


@router.get("", response_model=SimulationList)
def list_simulations(db: DB, user: CurrentUser, site_id: uuid.UUID | None = None,
                     limit: int = Query(100, ge=1, le=500), offset: int = Query(0, ge=0)):
    items = repo.list_simulations(db, user, site_id)
    return SimulationList(items=[service.summary(s, user) for s in items[offset:offset + limit]], total=len(items))


@router.get("/{simulation_id}", response_model=SimulationOut)
def get(simulation_id: uuid.UUID, db: DB, user: CurrentUser):
    return service.detail(service.require(db, user, simulation_id), user)


@router.patch("/{simulation_id}/publish", response_model=SimulationOut)
def publish(simulation_id: uuid.UUID, data: PublishIn, db: DB, user: Editor):
    return service.detail(service.publish(db, user, simulation_id, data.is_published), user)


@router.delete("/{simulation_id}", status_code=204)
def delete(simulation_id: uuid.UUID, db: DB, user: Editor):
    service.delete(db, user, simulation_id)
    return Response(status_code=204)
