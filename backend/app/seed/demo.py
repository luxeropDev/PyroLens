"""Загрузка синтетических данных из data/demo. Идемпотентна."""

import json
import secrets
from datetime import timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.security import hash_password, utcnow
from ..models import TailingsSite, User
from ..schemas.simulation import SimulationRunIn
from ..schemas.site import METAL_COLUMNS, SiteCreate, AnalysisIn
from ..services import simulations, sites

DEMO_EMAIL = "demo-system@mycomine.example"
DEMO_SOURCE = "DEMO DATA — синтетический набор MycoMine KZ"


def _demo_author(db: Session) -> User:
    """Технический автор демо-записей. Заблокирован, войти под ним нельзя."""
    user = db.scalars(select(User).where(User.email == DEMO_EMAIL)).first()
    if user is None:
        user = User(email=DEMO_EMAIL, username="demo-data", role="ANALYST", is_active=False,
                    password_hash=hash_password(secrets.token_urlsafe(48)))
        db.add(user)
        db.flush()
    return user


def seed_demo(db: Session) -> str:
    author = _demo_author(db)
    if db.scalar(select(TailingsSite.id).where(TailingsSite.created_by == author.id).limit(1)):
        db.commit()
        return "Демо-данные уже загружены."
    data = json.loads((Path(get_settings().demo_data_dir) / "demo_data.json").read_text(encoding="utf-8"))

    created: dict[str, TailingsSite] = {}
    analyses_total = 0
    for entry in data["sites"]:
        analyses = entry.pop("analyses")
        key = entry.pop("key")
        site = sites.create_site(db, author, SiteCreate(**entry, is_synthetic=True, is_published=True,
                                                        coordinate_source="SYNTHETIC: условная точка")
                                 if entry.get("latitude") is not None
                                 else SiteCreate(**entry, is_synthetic=True, is_published=True))
        for item in analyses:
            sites.build_analysis(db, author, site, AnalysisIn(
                **item, source_name=DEMO_SOURCE, source_type="demo", is_synthetic=True,
                notes="DEMO / SYNTHETIC DATA. Не является результатом лабораторного исследования."))
            analyses_total += 1
        created[key] = site
    db.commit()

    for index, spec in enumerate(data["simulations"]):
        site = created[spec["site"]]
        db.refresh(site)
        a = sites.latest_analysis(site)
        chemistry = {m: getattr(a, c) for m, c in METAL_COLUMNS.items()}
        chemistry |= {"ph": a.ph, "sulfide_sulfur_pct": a.sulfide_sulfur_pct, "moisture_pct": a.moisture_pct}
        payload = {
            "material_mass_t": site.mass_t, "waste_type": site.waste_type, "mineralogy": site.mineralogy,
            "sulfides_present": site.sulfides_present, "chemistry": chemistry,
            "data_confidence": a.data_confidence, "lab_source": DEMO_SOURCE,
            "measurement_date": a.measured_at.isoformat(), "is_synthetic": True, **spec["input"],
        }
        result = simulations.run(db, author, SimulationRunIn(
            site_id=site.id, analysis_id=a.id, title=spec["title"], input=payload))
        # Разные условные даты, чтобы динамика в демонстрации была читаемой.
        result.created_at = utcnow() - timedelta(days=spec.get("days_ago", index))
        result.is_published = True
        db.commit()
    return (f"Загружено синтетических объектов: {len(created)}, анализов: {analyses_total}, "
            f"симуляций: {len(data['simulations'])}.")
