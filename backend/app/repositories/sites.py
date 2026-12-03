import uuid

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, selectinload

from ..models import DataSource, TailingsSite, User


def visible_sites(user: User):
    query = select(TailingsSite).options(selectinload(TailingsSite.analyses), selectinload(TailingsSite.author))
    if user.role == "VIEWER":
        query = query.where(TailingsSite.is_published.is_(True))
    return query


def list_sites(db: Session, user: User, search: str | None = None, region: str | None = None,
               waste_type: str | None = None) -> list[TailingsSite]:
    query = visible_sites(user)
    if region:
        query = query.where(TailingsSite.region == region)
    if waste_type:
        query = query.where(TailingsSite.waste_type == waste_type)
    if search:
        pattern = search.strip()
        query = query.where(or_(
            TailingsSite.name.icontains(pattern, autoescape=True),
            TailingsSite.city.icontains(pattern, autoescape=True),
            TailingsSite.region.icontains(pattern, autoescape=True),
        ))
    return list(db.scalars(query.order_by(TailingsSite.name)))


def get_site(db: Session, user: User, site_id: uuid.UUID) -> TailingsSite | None:
    return db.scalars(visible_sites(user).where(TailingsSite.id == site_id)).first()


def get_or_create_source(db: Session, name: str, source_type: str, reference: str | None) -> DataSource:
    source = db.scalars(select(DataSource).where(DataSource.name == name)).first()
    if source is None:
        source = DataSource(name=name, source_type=source_type, reference=reference,
                            is_synthetic=source_type == "demo")
        db.add(source)
        db.flush()
    return source
