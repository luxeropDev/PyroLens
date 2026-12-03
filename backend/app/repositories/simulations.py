import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from ..models import ResearchReport, Simulation, User


def visible_simulations(user: User):
    query = select(Simulation).options(
        selectinload(Simulation.site), selectinload(Simulation.author), selectinload(Simulation.results)
    )
    if user.role == "ANALYST":
        query = query.where(or_(Simulation.is_published.is_(True), Simulation.author_id == user.id))
    elif user.role == "VIEWER":
        query = query.where(Simulation.is_published.is_(True))
    return query


def list_simulations(db: Session, user: User, site_id: uuid.UUID | None = None) -> list[Simulation]:
    query = visible_simulations(user)
    if site_id:
        query = query.where(Simulation.site_id == site_id)
    return list(db.scalars(query.order_by(Simulation.created_at.desc())))


def get_simulation(db: Session, user: User, simulation_id: uuid.UUID) -> Simulation | None:
    return db.scalars(visible_simulations(user).where(Simulation.id == simulation_id)).first()


def visible_reports(user: User):
    query = select(ResearchReport).options(selectinload(ResearchReport.author))
    if user.role == "ANALYST":
        query = query.where(or_(ResearchReport.is_published.is_(True), ResearchReport.author_id == user.id))
    elif user.role == "VIEWER":
        query = query.where(ResearchReport.is_published.is_(True))
    return query
