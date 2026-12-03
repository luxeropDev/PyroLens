"""Агрегаты для дашборда и аналитики. Всё вычисляется из БД с учётом прав пользователя."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import ScientificParameter, User
from ..repositories import simulations as sim_repo
from ..repositories import sites as site_repo
from ..scientific_engine.risk import CATEGORY_LABELS, assess_environmental_risk
from ..scientific_engine.scenarios import SCENARIO_NAMES, SCENARIOS
from ..scientific_engine.units import METALS
from .simulations import summary
from .sites import concentrations, site_out

RECOVERY_TARGETS = ("Cu", "Zn")


@dataclass
class Filters:
    region: str | None = None
    waste_type: str | None = None
    metal: str | None = None
    date_from: date | None = None
    date_to: date | None = None
    verification: str | None = None


def _analysis_for(site, f: Filters):
    """Последний анализ объекта, удовлетворяющий фильтрам даты и верификации."""
    items = [
        a for a in site.analyses
        if (a.verification_status == f.verification if f.verification else a.verification_status != "rejected")
        and (f.date_from is None or a.measured_at >= f.date_from)
        and (f.date_to is None or a.measured_at <= f.date_to)
    ]
    return max(items, key=lambda a: (a.measured_at, a.created_at), default=None)


def _dataset(db: Session, user: User, f: Filters):
    sites = site_repo.list_sites(db, user, region=f.region, waste_type=f.waste_type)
    pairs = [(s, _analysis_for(s, f)) for s in sites]
    if f.verification or f.date_from or f.date_to:
        pairs = [(s, a) for s, a in pairs if a is not None]
    return pairs


def _simulations(db: Session, user: User, f: Filters):
    site_ids = {s.id for s, _ in _dataset(db, user, Filters(f.region, f.waste_type, verification=f.verification))}
    return [
        s for s in sim_repo.list_simulations(db, user)
        if s.site_id in site_ids
        and (f.date_from is None or s.created_at.date() >= f.date_from)
        and (f.date_to is None or s.created_at.date() <= f.date_to)
    ]


def _latest_per_site(simulations):
    latest = {}
    for s in simulations:  # отсортированы по убыванию даты
        latest.setdefault(s.site_id, s)
    return list(latest.values())


def _averages(pairs) -> list[dict]:
    result = []
    for metal in METALS:
        values = [v for _, a in pairs if (v := concentrations(a)[metal]) is not None]
        result.append({"metal": metal, "mean_mg_kg": sum(values) / len(values) if values else None,
                       "max_mg_kg": max(values, default=None), "n": len(values)})
    return result


def _recovery(simulations) -> dict:
    """Сумма диапазонов извлечения Cu+Zn по последней комбинированной/биосимуляции каждого объекта."""
    totals = {"low_t": 0.0, "high_t": 0.0}
    counted = without = 0
    synthetic = False
    for s in _latest_per_site(simulations):
        result = next((r for r in s.results if r.scenario == "bioleaching"), None)
        if result is None or result.recovered_high_kg is None:
            without += 1
            continue
        counted += 1
        synthetic |= s.is_synthetic
        for metal in RECOVERY_TARGETS:
            data = result.metals.get(metal)
            if data and data["recovered_high_kg"] is not None:
                totals["low_t"] += data["recovered_low_kg"] / 1000
                totals["high_t"] += data["recovered_high_kg"] / 1000
    return {**totals, "metals": list(RECOVERY_TARGETS), "sites_counted": counted,
            "sites_without_estimate": without, "includes_synthetic": synthetic}


def overview(db: Session, user: User) -> dict:
    pairs = _dataset(db, user, Filters())
    simulations = sim_repo.list_simulations(db, user)
    risks = {s.id: assess_environmental_risk(concentrations(a)) for s, a in pairs}
    elevated = [s for s, _ in pairs if risks[s.id]["overall_category"] == "elevated"]
    synthetic_sites = sum(s.is_synthetic for s, _ in pairs)

    notifications = []

    def note(level: str, title: str, text: str, link: str | None = None):
        notifications.append({"level": level, "title": title, "text": text, "link": link})

    if synthetic_sites:
        note("info", "DEMO / SYNTHETIC DATA",
             f"{synthetic_sites} из {len(pairs)} объектов содержат синтетические данные.", "/sites")
    no_analysis = [s for s, a in pairs if a is None]
    if no_analysis:
        note("warning", "Объекты без анализов", f"{len(no_analysis)}: риск не может быть оценён.",
             f"/sites/{no_analysis[0].id}")
    unverified = sum(a.verification_status == "unverified" for s, _ in pairs for a in s.analyses)
    if unverified:
        note("warning", "Неверифицированные анализы", f"{unverified} записей ожидают проверки.", "/sites")
    if elevated:
        note("danger", "Повышенный скрининговый риск", f"Объектов: {len(elevated)}.", "/map")
    if not db.scalar(select(func.count()).select_from(ScientificParameter).where(
            ScientificParameter.category == "regulatory_reference", ScientificParameter.is_active.is_(True))):
        note("info", "Нормативы не загружены",
             "Скрининг выполняется относительно геохимического фона, а не санитарных нормативов.",
             "/admin" if user.role == "ADMIN" else None)

    averages = _averages(pairs)
    trace = [a for a in averages if a["metal"] != "Fe" and a["mean_mg_kg"] is not None]
    return {
        "sites_count": len(pairs),
        "simulations_count": len(simulations),
        "elevated_risk_count": len(elevated),
        "insufficient_count": sum(r["overall_category"] == "insufficient" for r in risks.values()),
        "mean_concentrations": averages,
        "mean_trace_sum_mg_kg": sum(a["mean_mg_kg"] for a in trace) if trace else None,
        "recovery_potential": _recovery(simulations),
        "recent_simulations": [summary(s, user).model_dump(mode="json") for s in simulations[:5]],
        "sites": [site_out(s, user).model_dump(mode="json") for s, _ in pairs],
        "notifications": notifications,
        "includes_synthetic": bool(synthetic_sites),
    }


def metals(db: Session, user: User, f: Filters) -> dict:
    pairs = _dataset(db, user, f)
    selected = [f.metal] if f.metal else list(METALS)
    by_site = [
        {"site_id": str(s.id), "name": s.name, "region": s.region, "is_synthetic": s.is_synthetic,
         "measured_at": a.measured_at.isoformat(),
         **{m: concentrations(a)[m] for m in selected}}
        for s, a in pairs if a is not None and any(concentrations(a)[m] is not None for m in selected)
    ]
    waste = Counter(s.waste_type for s, _ in pairs)
    mass = defaultdict(float)
    for s, _ in pairs:
        mass[s.waste_type] += s.mass_t
    return {
        "by_site": by_site,
        "averages": [a for a in _averages(pairs) if a["metal"] in selected],
        "waste_types": [{"waste_type": k, "count": v, "mass_t": mass[k]} for k, v in waste.most_common()],
        "regions": sorted({s.region for s in site_repo.list_sites(db, user)}),
        "all_waste_types": sorted({s.waste_type for s in site_repo.list_sites(db, user)}),
    }


def risks(db: Session, user: User, f: Filters) -> dict:
    pairs = _dataset(db, user, f)
    overall = Counter()
    per_metal: dict[str, Counter] = defaultdict(Counter)
    rows = []
    for s, a in pairs:
        r = assess_environmental_risk(concentrations(a))
        overall[r["overall_category"]] += 1
        for m in r["metals"]:
            per_metal[m["metal"]][m["category"]] += 1
        rows.append({"site_id": str(s.id), "name": s.name, "category": r["overall_category"],
                     "label": r["overall_label"], "drivers": r["drivers"]})
    keys = ("low", "moderate", "elevated", "insufficient")
    metals_list = [f.metal] if f.metal and f.metal in per_metal else list(per_metal)
    if f.metal == "Fe":
        metals_list = []
    return {
        "distribution": [{"category": k, "label": CATEGORY_LABELS[k], "count": overall[k]} for k in keys],
        "by_metal": [{"metal": m, **{k: per_metal[m][k] for k in keys}} for m in metals_list],
        "sites": rows,
    }


def scenarios(db: Session, user: User, f: Filters) -> dict:
    simulations = _simulations(db, user, f)

    def values(result):
        if f.metal:
            return result.metals.get(f.metal)
        return {k: getattr(result, k) for k in (
            "initial_kg", "residual_low_kg", "residual_high_kg", "mobilized_low_kg",
            "mobilized_high_kg", "recovered_low_kg", "recovered_high_kg")}

    comparison = []
    latest = _latest_per_site(simulations)
    for key in SCENARIOS:
        total = defaultdict(float)
        recovered_defined = 0
        n = 0
        for s in latest:
            result = next((r for r in s.results if r.scenario == key), None)
            data = result and values(result)
            if not data:
                continue
            n += 1
            for name in ("initial_kg", "residual_low_kg", "residual_high_kg", "mobilized_low_kg", "mobilized_high_kg"):
                total[name] += data[name]
            if data["recovered_high_kg"] is not None:
                recovered_defined += 1
                total["recovered_low_kg"] += data["recovered_low_kg"]
                total["recovered_high_kg"] += data["recovered_high_kg"]
        comparison.append({
            "scenario": key, "name": SCENARIO_NAMES[key], "simulations": n,
            **{k: total[k] for k in ("initial_kg", "residual_low_kg", "residual_high_kg",
                                     "mobilized_low_kg", "mobilized_high_kg")},
            "recovered_low_kg": total["recovered_low_kg"] if recovered_defined else None,
            "recovered_high_kg": total["recovered_high_kg"] if recovered_defined else None,
            "recovery_estimates": recovered_defined,
        })

    series, per_day = [], Counter()
    for s in reversed(simulations):
        per_day[s.created_at.date().isoformat()] += 1
        result = next((r for r in s.results if r.scenario == "bioleaching"), None)
        data = result and values(result)
        if data:
            series.append({"id": str(s.id), "title": s.title, "site": s.site.name,
                           "date": s.created_at.isoformat(), "initial_kg": data["initial_kg"],
                           "residual_low_kg": data["residual_low_kg"],
                           "residual_high_kg": data["residual_high_kg"],
                           "mobilized_low_kg": data["mobilized_low_kg"],
                           "mobilized_high_kg": data["mobilized_high_kg"]})
    cumulative, timeline = 0, []
    for day, count in sorted(per_day.items()):
        cumulative += count
        timeline.append({"date": day, "count": count, "cumulative": cumulative})
    return {
        "comparison": comparison, "series": series[-30:], "timeline": timeline,
        "sites_counted": len(latest), "metal": f.metal,
        "includes_synthetic": any(s.is_synthetic for s in simulations),
        "note": "Суммы по последней симуляции каждого объекта; без выбранного элемента Fe исключено.",
    }
