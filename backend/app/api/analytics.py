from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends

from ..schemas.site import Verification
from ..services import analytics as service
from .deps import DB, CurrentUser

router = APIRouter(prefix="/analytics", tags=["analytics"])


def filters(region: str | None = None, waste_type: str | None = None,
            metal: Literal["Fe", "Cu", "Zn", "Pb", "Cd", "As"] | None = None,
            date_from: date | None = None, date_to: date | None = None,
            verification: Verification | None = None) -> service.Filters:
    return service.Filters(region, waste_type, metal, date_from, date_to, verification)


F = Annotated[service.Filters, Depends(filters)]


@router.get("/overview")
def overview(db: DB, user: CurrentUser):
    return service.overview(db, user)


@router.get("/metals")
def metals(db: DB, user: CurrentUser, f: F):
    return service.metals(db, user, f)


@router.get("/risks")
def risks(db: DB, user: CurrentUser, f: F):
    return service.risks(db, user, f)


@router.get("/scenarios")
def scenarios(db: DB, user: CurrentUser, f: F):
    return service.scenarios(db, user, f)
