import uuid

from sqlalchemy.orm import Session

from ..models import AuditLog, User


def record(db: Session, user: User | None, action: str, entity_type: str | None = None,
           entity_id: uuid.UUID | str | None = None, details: dict | None = None, ip: str | None = None) -> None:
    """Добавляет запись в текущую транзакцию; commit выполняет вызывающий."""
    db.add(AuditLog(
        user_id=user.id if user else None, action=action, entity_type=entity_type,
        entity_id=str(entity_id) if entity_id else None, details=details, ip=ip,
    ))
