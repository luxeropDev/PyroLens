import uuid

from sqlalchemy import update as sql_update
from sqlalchemy.orm import Session

from ..core.errors import ApiError
from ..models import ChemicalAnalysis, ResearchReport, Simulation, TailingsSite, User
from ..repositories import sites as repo
from ..schemas.site import METAL_COLUMNS, AnalysisIn, AnalysisOut, SiteCreate, SiteOut, SiteUpdate
from ..scientific_engine.risk import assess_environmental_risk
from . import audit

SOURCE_FIELDS = {"source_name", "source_type", "source_reference"}


def can_edit(user: User, owner_id: uuid.UUID | None) -> bool:
    return user.role == "ADMIN" or (user.role == "ANALYST" and owner_id == user.id)


def concentrations(analysis: ChemicalAnalysis | None) -> dict[str, float | None]:
    return {m: getattr(analysis, c) if analysis else None for m, c in METAL_COLUMNS.items()}


def latest_analysis(site: TailingsSite) -> ChemicalAnalysis | None:
    """Последний по дате анализ, кроме отклонённых."""
    usable = [a for a in site.analyses if a.verification_status != "rejected"]
    return max(usable, key=lambda a: (a.measured_at, a.created_at), default=None)


def analysis_out(a: ChemicalAnalysis) -> AnalysisOut:
    values = [v for v in concentrations(a).values() if v is not None]
    data = {k: getattr(a, k) for k in AnalysisOut.model_fields if hasattr(a, k)}
    return AnalysisOut(
        **data, source_name=a.data_source.name, source_type=a.data_source.source_type,
        source_reference=a.data_source.reference,
        total_metals_mg_kg=sum(values) if values else None, metals_measured=len(values),
    )


def site_out(site: TailingsSite, user: User) -> SiteOut:
    latest = latest_analysis(site)
    risk = assess_environmental_risk(concentrations(latest))
    skip = {"author", "latest_analysis", "analyses_count", "risk_category", "risk_label", "can_edit"}
    data = {k: getattr(site, k) for k in SiteOut.model_fields if k not in skip}
    return SiteOut(
        **data, author=site.author.username if site.author else None,
        latest_analysis=analysis_out(latest) if latest else None, analyses_count=len(site.analyses),
        risk_category=risk["overall_category"], risk_label=risk["overall_label"],
        can_edit=can_edit(user, site.created_by),
    )


def require_site(db: Session, user: User, site_id: uuid.UUID, write: bool = False) -> TailingsSite:
    site = repo.get_site(db, user, site_id)
    if site is None:
        raise ApiError(404, "Объект не найден")
    if write and not can_edit(user, site.created_by):
        raise ApiError(403, "Недостаточно прав для изменения этого объекта")
    return site


def _check_verification(user: User, status: str) -> None:
    if status != "unverified" and user.role != "ADMIN":
        raise ApiError(403, "Статус верификации может устанавливать только администратор")


def build_analysis(db: Session, user: User, site: TailingsSite, data: AnalysisIn) -> ChemicalAnalysis:
    _check_verification(user, data.verification_status)
    source = repo.get_or_create_source(db, data.source_name, data.source_type, data.source_reference)
    values = data.model_dump(exclude=SOURCE_FIELDS)
    values["is_synthetic"] = data.is_synthetic or source.is_synthetic or site.is_synthetic
    analysis = ChemicalAnalysis(**values, data_source=source, created_by=user.id)
    site.analyses.append(analysis)
    db.flush()
    return analysis


def create_site(db: Session, user: User, data: SiteCreate, commit: bool = True) -> TailingsSite:
    site = TailingsSite(**data.model_dump(exclude={"analysis"}), created_by=user.id, analyses=[])
    db.add(site)
    db.flush()
    if data.analysis:
        build_analysis(db, user, site, data.analysis)
    audit.record(db, user, "site.create", "site", site.id, {"name": site.name})
    if commit:
        db.commit()
        db.refresh(site)
    return site


def update_site(db: Session, user: User, site_id: uuid.UUID, data: SiteUpdate) -> TailingsSite:
    site = require_site(db, user, site_id, write=True)
    if site.is_synthetic and not data.is_synthetic:
        raise ApiError(400, "Пометку SYNTHETIC нельзя снять с демонстрационного объекта")
    for key, value in data.model_dump().items():
        setattr(site, key, value)
    if not site.is_published:
        # Снятие объекта с публикации скрывает и производные исследования.
        for model in (Simulation, ResearchReport):
            db.execute(sql_update(model).where(model.site_id == site.id).values(is_published=False))
    audit.record(db, user, "site.update", "site", site.id)
    db.commit()
    db.refresh(site)
    return site


def delete_site(db: Session, user: User, site_id: uuid.UUID) -> None:
    site = require_site(db, user, site_id, write=True)
    foreign = [s for s in site.simulations if s.author_id != user.id]
    if foreign and user.role != "ADMIN":
        raise ApiError(409, "На объекте есть исследования других авторов; удаление доступно администратору")
    audit.record(db, user, "site.delete", "site", site.id, {"name": site.name})
    db.delete(site)
    db.commit()


def add_analysis(db: Session, user: User, site_id: uuid.UUID, data: AnalysisIn) -> ChemicalAnalysis:
    site = require_site(db, user, site_id, write=True)
    analysis = build_analysis(db, user, site, data)
    audit.record(db, user, "analysis.create", "analysis", analysis.id, {"site_id": str(site.id)})
    db.commit()
    return analysis


def set_verification(db: Session, user: User, analysis_id: uuid.UUID, status: str) -> ChemicalAnalysis:
    analysis = db.get(ChemicalAnalysis, analysis_id)
    if analysis is None:
        raise ApiError(404, "Анализ не найден")
    if analysis.is_synthetic and status == "verified":
        raise ApiError(400, "Синтетические данные не могут получить статус «верифицировано»")
    analysis.verification_status = status
    audit.record(db, user, "analysis.verify", "analysis", analysis.id, {"status": status})
    db.commit()
    return analysis


def delete_analysis(db: Session, user: User, analysis_id: uuid.UUID) -> None:
    analysis = db.get(ChemicalAnalysis, analysis_id)
    if analysis is None:
        raise ApiError(404, "Анализ не найден")
    require_site(db, user, analysis.site_id, write=True)
    audit.record(db, user, "analysis.delete", "analysis", analysis.id)
    db.delete(analysis)
    db.commit()
