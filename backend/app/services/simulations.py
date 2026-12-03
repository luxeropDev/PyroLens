import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.errors import ApiError
from ..models import ChemicalAnalysis, ScientificParameter, Simulation, SimulationResult, User
from ..repositories import simulations as repo
from ..schemas.simulation import SimulationOut, SimulationRunIn, SimulationSummary
from ..scientific_engine import MODEL_VERSION, SimulationInput, run_simulation
from ..scientific_engine.arsenic import LABELS as ARSENIC_LABELS
from ..scientific_engine.suitability import LABELS as SUITABILITY_LABELS
from ..scientific_engine.types import RegulatoryReference
from ..scientific_engine.uncertainty import LABELS as CONFIDENCE_LABELS
from . import audit
from .sites import can_edit, concentrations, require_site


def regulatory_references(db: Session) -> list[RegulatoryReference]:
    rows = db.scalars(select(ScientificParameter).where(
        ScientificParameter.category == "regulatory_reference", ScientificParameter.is_active.is_(True)))
    return [RegulatoryReference(metal=p.metal, value_mg_kg=p.value, name=p.name, source=p.source,
                                effective_date=p.effective_date.isoformat()) for p in rows]


def _matches(inp: SimulationInput, analysis: ChemicalAnalysis) -> bool:
    expected = concentrations(analysis) | {
        "ph": analysis.ph, "sulfide_sulfur_pct": analysis.sulfide_sulfur_pct,
        "moisture_pct": analysis.moisture_pct,
    }
    return all(getattr(inp.chemistry, k) == v for k, v in expected.items())


def _summarize(output: dict) -> list[SimulationResult]:
    results = []
    for key, scenario in output["scenarios"].items():
        low, high = scenario["totals"]["low"], scenario["totals"]["high"]
        defined = scenario["recovery_defined"]
        metals = {
            m: {"initial_kg": d["initial_kg"],
                "residual_low_kg": d["cases"]["high"]["residual_kg"],
                "residual_high_kg": d["cases"]["low"]["residual_kg"],
                "mobilized_low_kg": d["cases"]["low"]["mobilized_kg"],
                "mobilized_high_kg": d["cases"]["high"]["mobilized_kg"],
                "recovered_low_kg": d["cases"]["low"]["recovered_kg"] if defined else None,
                "recovered_high_kg": d["cases"]["high"]["recovered_kg"] if defined else None}
            for m, d in scenario["metals"].items()
        }
        results.append(SimulationResult(
            scenario=key, initial_kg=low["initial_excl_fe_kg"],
            residual_low_kg=high["residual_excl_fe_kg"], residual_high_kg=low["residual_excl_fe_kg"],
            mobilized_low_kg=low["mobilized_excl_fe_kg"], mobilized_high_kg=high["mobilized_excl_fe_kg"],
            recovered_low_kg=low["recovered_excl_fe_kg"] if defined else None,
            recovered_high_kg=high["recovered_excl_fe_kg"] if defined else None,
            metals=metals, risk_level=scenario["secondary_risk"]["level"],
        ))
    return results


def run(db: Session, user: User, data: SimulationRunIn) -> Simulation:
    site = require_site(db, user, data.site_id)
    analysis = None
    if data.analysis_id:
        analysis = db.get(ChemicalAnalysis, data.analysis_id)
        if analysis is None or analysis.site_id != site.id:
            raise ApiError(422, "Выбранный анализ не относится к объекту")
        if analysis.verification_status == "rejected":
            raise ApiError(422, "Отклонённый анализ нельзя использовать в расчёте")

    # Статусы происхождения определяет сервер, а не клиент.
    unchanged = analysis is not None and _matches(data.input, analysis)
    synthetic = site.is_synthetic or bool(analysis and analysis.is_synthetic) or data.input.is_synthetic
    inp = data.input.model_copy(update={
        "is_synthetic": synthetic,
        "data_verified": bool(unchanged and analysis.verification_status == "verified" and not synthetic),
    })
    output = run_simulation(inp, regulatory_references(db))
    if analysis is not None and not unchanged:
        output["assumptions"].append("Химические значения изменены пользователем относительно выбранного анализа.")
    if analysis is None:
        output["assumptions"].append("Химические значения введены вручную без привязки к сохранённому анализу.")

    simulation = Simulation(
        site_id=site.id, analysis_id=analysis.id if analysis else None, author_id=user.id,
        title=data.title or f"{site.name}: сценарный расчёт",
        model_version=MODEL_VERSION, input=inp.model_dump(mode="json"), output=output,
        duration_days=inp.duration_days, suitability=output["suitability"]["category"],
        confidence=output["uncertainty"]["level"], arsenic_risk=output["arsenic"]["level"],
        is_synthetic=synthetic, results=_summarize(output),
    )
    db.add(simulation)
    db.flush()
    audit.record(db, user, "simulation.run", "simulation", simulation.id, {"site_id": str(site.id)})
    db.commit()
    return repo.get_simulation(db, user, simulation.id)


def summary(s: Simulation, user: User) -> SimulationSummary:
    return SimulationSummary(
        id=s.id, title=s.title, site_id=s.site_id, site_name=s.site.name, region=s.site.region,
        author=s.author.username, model_version=s.model_version, duration_days=s.duration_days,
        suitability=s.suitability, suitability_label=SUITABILITY_LABELS[s.suitability],
        confidence=s.confidence, confidence_label=CONFIDENCE_LABELS[s.confidence],
        arsenic_risk=s.arsenic_risk, arsenic_label=ARSENIC_LABELS[s.arsenic_risk],
        is_synthetic=s.is_synthetic, is_published=s.is_published, created_at=s.created_at,
        can_edit=can_edit(user, s.author_id),
    )


def detail(s: Simulation, user: User) -> SimulationOut:
    return SimulationOut(**summary(s, user).model_dump(), analysis_id=s.analysis_id,
                         input=s.input, output=s.output)


def require(db: Session, user: User, simulation_id: uuid.UUID, write: bool = False) -> Simulation:
    simulation = repo.get_simulation(db, user, simulation_id)
    if simulation is None:
        raise ApiError(404, "Симуляция не найдена")
    if write and not can_edit(user, simulation.author_id):
        raise ApiError(403, "Недостаточно прав для изменения этого исследования")
    return simulation


def delete(db: Session, user: User, simulation_id: uuid.UUID) -> None:
    simulation = require(db, user, simulation_id, write=True)
    audit.record(db, user, "simulation.delete", "simulation", simulation.id)
    db.delete(simulation)
    db.commit()


def publish(db: Session, user: User, simulation_id: uuid.UUID, value: bool) -> Simulation:
    simulation = require(db, user, simulation_id, write=True)
    if value and not simulation.site.is_published:
        raise ApiError(409, "Сначала опубликуйте объект исследования")
    simulation.is_published = value
    audit.record(db, user, "simulation.publish", "simulation", simulation.id, {"published": value})
    db.commit()
    return simulation
