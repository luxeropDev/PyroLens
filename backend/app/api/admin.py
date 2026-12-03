import uuid

from fastapi import APIRouter, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from ..core.errors import ApiError
from ..models import AuditLog, DataSource, ScientificParameter, User
from ..schemas.auth import ActiveIn, RoleIn, UserOut
from ..schemas.simulation import ParameterIn, ParameterOut
from ..services import audit, auth as auth_service
from .deps import DB, Admin, CurrentUser

router = APIRouter(tags=["admin"])


def _target(db, user_id: uuid.UUID) -> User:
    target = db.get(User, user_id)
    if target is None:
        raise ApiError(404, "Пользователь не найден")
    return target


@router.get("/admin/users", response_model=list[UserOut])
def users(db: DB, admin: Admin):
    return list(db.scalars(select(User).order_by(User.created_at)))


@router.put("/admin/users/{user_id}/role", response_model=UserOut)
def set_role(user_id: uuid.UUID, data: RoleIn, db: DB, admin: Admin):
    target = _target(db, user_id)
    if target.id == admin.id:
        raise ApiError(409, "Нельзя изменить собственную роль")
    previous, target.role = target.role, data.role
    audit.record(db, admin, "admin.role_changed", "user", target.id, {"from": previous, "to": data.role})
    db.commit()
    return target


@router.put("/admin/users/{user_id}/active", response_model=UserOut)
def set_active(user_id: uuid.UUID, data: ActiveIn, db: DB, admin: Admin):
    target = _target(db, user_id)
    if target.id == admin.id:
        raise ApiError(409, "Нельзя заблокировать собственную учётную запись")
    target.is_active = data.is_active
    if not data.is_active:
        auth_service.revoke_all(db, target)
    audit.record(db, admin, "admin.active_changed", "user", target.id, {"active": data.is_active})
    db.commit()
    return target


@router.post("/admin/users/{user_id}/reset-code")
def reset_code(user_id: uuid.UUID, db: DB, admin: Admin):
    code, minutes = auth_service.create_reset_code(db, admin, _target(db, user_id))
    return {"code": code, "expires_in_minutes": minutes}


@router.get("/admin/audit")
def audit_log(db: DB, admin: Admin, limit: int = Query(100, ge=1, le=500)):
    rows = db.scalars(select(AuditLog).options(selectinload(AuditLog.user))
                      .order_by(AuditLog.created_at.desc()).limit(limit))
    return [{"id": str(r.id), "created_at": r.created_at.isoformat(), "action": r.action,
             "user": r.user.username if r.user else None, "entity_type": r.entity_type,
             "entity_id": r.entity_id, "details": r.details, "ip": r.ip} for r in rows]


@router.get("/parameters", response_model=list[ParameterOut])
def parameters(db: DB, user: CurrentUser):
    return list(db.scalars(select(ScientificParameter).order_by(ScientificParameter.category,
                                                                ScientificParameter.name)))


def _apply(parameter: ScientificParameter, data: ParameterIn) -> None:
    kinetic = data.category == "kinetic_calibration"
    parameter.category, parameter.name, parameter.source = data.category, data.name, data.source
    parameter.metal = data.metal
    parameter.value = None if kinetic else data.value
    parameter.payload = {"k_low": data.k_low, "k_mid": data.k_mid, "k_high": data.k_high} if kinetic else None
    parameter.unit = "1/day" if kinetic else "mg/kg"
    parameter.effective_date, parameter.is_active = data.effective_date, data.is_active


@router.post("/admin/parameters", response_model=ParameterOut, status_code=201)
def create_parameter(data: ParameterIn, db: DB, admin: Admin):
    parameter = ScientificParameter(created_by=admin.id)
    _apply(parameter, data)
    db.add(parameter)
    db.flush()
    audit.record(db, admin, "parameter.create", "parameter", parameter.id, {"name": data.name})
    db.commit()
    return parameter


@router.put("/admin/parameters/{parameter_id}", response_model=ParameterOut)
def update_parameter(parameter_id: uuid.UUID, data: ParameterIn, db: DB, admin: Admin):
    parameter = db.get(ScientificParameter, parameter_id)
    if parameter is None:
        raise ApiError(404, "Параметр не найден")
    _apply(parameter, data)
    audit.record(db, admin, "parameter.update", "parameter", parameter.id)
    db.commit()
    return parameter


@router.delete("/admin/parameters/{parameter_id}", status_code=204)
def delete_parameter(parameter_id: uuid.UUID, db: DB, admin: Admin):
    parameter = db.get(ScientificParameter, parameter_id)
    if parameter is None:
        raise ApiError(404, "Параметр не найден")
    audit.record(db, admin, "parameter.delete", "parameter", parameter.id, {"name": parameter.name})
    db.delete(parameter)
    db.commit()
    return Response(status_code=204)


@router.get("/data-sources")
def data_sources(db: DB, user: CurrentUser):
    return [{"id": str(s.id), "name": s.name, "source_type": s.source_type, "reference": s.reference,
             "is_synthetic": s.is_synthetic} for s in db.scalars(select(DataSource).order_by(DataSource.name))]
