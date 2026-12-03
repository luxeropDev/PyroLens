"""Оркестратор научного ядра: чистая функция «вход → результат»."""

from .arsenic import assess_arsenic
from .kinetics import ILLUSTRATIVE_LABEL, conversion_curve, resolve_kinetics
from .mycoremediation import assess_stabilization
from .phytoremediation import describe_phytoremediation
from .references import LITERATURE
from .risk import assess_environmental_risk
from .scenarios import SCENARIOS, mobilization_fractions, run_scenario
from .suitability import assess_suitability
from .types import RegulatoryReference, SimulationInput
from .uncertainty import assess_confidence, monte_carlo_initial_mass
from .units import METALS, dry_mass_t
from .version import MODEL_VERSION

LIMITATIONS = [
    "Расчётные оценки не являются результатами лабораторных измерений.",
    "Модель первого порядка не описывает лаг-фазу, пассивацию, массообмен и смену лимитирующих стадий.",
    "X(t) — доля превращения доступной фазы; доля мобилизации = доступная доля × X(t).",
    "Токсичность среды, окислительно-восстановительные условия и доступность Fe²⁺ не моделируются.",
    "Растворённый металл не является извлечённым товарным продуктом.",
    "Платформа не является лабораторным протоколом и не содержит инструкций по обработке отходов.",
]


def _assumptions(inp: SimulationInput, kinetics: dict, fractions: dict, mass_warning: str | None) -> list[str]:
    items = [
        "Концентрации отнесены к сухому веществу и считаются представительными для всей массы.",
        f"Кинетика: {kinetics['source']} k = {kinetics['k_low']:g}…{kinetics['k_high']:g} 1/сут.",
    ]
    for metal, info in fractions.items():
        if info["modelled"]:
            a = info["availability"]
            items.append(f"Доступная доля {metal}: {a['low']:.0%}…{a['high']:.0%} — {a['basis']}.")
    for label, rng in (
        ("Эффективность выделения из раствора", inp.recovery_efficiency),
        ("Неучтённая доля мобилизованного", inp.unaccounted_fraction),
    ):
        if rng:
            items.append(f"{label}: {rng.low:.0%}…{rng.high:.0%} — {rng.source}.")
        else:
            items.append(f"{label}: не задана, принята равной 0.")
    if inp.myco:
        lab, imm = inp.myco.labile_fraction, inp.myco.immobilized_fraction
        items.append(f"Подвижная фракция: {lab.low:.0%}…{lab.high:.0%} — {lab.source}.")
        items.append(f"Иммобилизуемая часть подвижной фракции: {imm.low:.0%}…{imm.high:.0%} — {imm.source}.")
    if mass_warning:
        items.append(mass_warning)
    return items


def _explain(suitability: dict, kinetics: dict, scenarios: dict, confidence: dict, arsenic: dict) -> list[str]:
    text = [f"Предпосылки для сульфидного биовыщелачивания: {suitability['label'].lower()}."]
    bio = scenarios["bioleaching"]
    parts = []
    for metal, data in bio["metals"].items():
        high = data["cases"]["high"]["mobilized_fraction"]
        if data["mobilization_modelled"] and high > 0:
            low = data["cases"]["low"]["mobilized_fraction"]
            parts.append(f"{metal}: {low:.0%}–{high:.0%}")
    if parts:
        text.append("Сценарный диапазон мобилизации из твёрдой фазы — " + "; ".join(parts) + ".")
    else:
        text.append("Мобилизация металлов в этом расчёте не прогнозируется.")
    if kinetics["mode"] == "illustrative":
        text.append(ILLUSTRATIVE_LABEL + ".")
    if not bio["recovery_defined"]:
        text.append("Эффективность выделения из раствора не задана, поэтому извлечённая масса не оценивается.")
    text.append(f"Риск мобилизации As: {arsenic['label'].lower()}.")
    text.append(f"Уровень уверенности модели: {confidence['label'].lower()} "
                f"({confidence['criteria_met']} из {confidence['criteria_total']} критериев полноты данных).")
    return text


def run_simulation(inp: SimulationInput, regulatory: list[RegulatoryReference] | None = None) -> dict:
    dry_t, mass_warning = dry_mass_t(inp.material_mass_t, inp.mass_basis, inp.chemistry.moisture_pct)
    kinetics = resolve_kinetics(inp.kinetics)
    fractions = mobilization_fractions(inp, kinetics)
    scenarios = {name: run_scenario(name, inp, dry_t, fractions) for name in SCENARIOS}
    concentrations = {m: getattr(inp.chemistry, m) for m in METALS}
    suitability = assess_suitability(inp)
    arsenic = assess_arsenic(inp)
    confidence = assess_confidence(inp)

    residual_share = {}
    for metal, data in scenarios["bioleaching"]["metals"].items():
        if data["mobilization_modelled"] and data["initial_kg"] > 0:
            residual_share[metal] = {
                "min": data["cases"]["high"]["residual_kg"] / data["initial_kg"],
                "max": data["cases"]["low"]["residual_kg"] / data["initial_kg"],
            }

    return {
        "model_version": MODEL_VERSION,
        "is_synthetic": inp.is_synthetic,
        "illustrative": kinetics["mode"] == "illustrative",
        "dry_mass_t": dry_t,
        "measured": {
            "concentrations_mg_kg": concentrations,
            "ph": inp.chemistry.ph,
            "sulfide_sulfur_pct": inp.chemistry.sulfide_sulfur_pct,
            "moisture_pct": inp.chemistry.moisture_pct,
            "arsenic_dissolved_mg_l": inp.arsenic.dissolved_mg_l,
        },
        "kinetics": {**kinetics, "curve": conversion_curve(kinetics, inp.duration_days),
                     "duration_days": inp.duration_days},
        "mobilization": fractions,
        "residual_share": residual_share,
        "scenarios": scenarios,
        "suitability": suitability,
        "arsenic": arsenic,
        "stabilization": assess_stabilization(inp),
        "phytoremediation": describe_phytoremediation(inp),
        "environmental_risk": assess_environmental_risk(concentrations, regulatory),
        "uncertainty": confidence,
        "monte_carlo": monte_carlo_initial_mass(inp),
        "assumptions": _assumptions(inp, kinetics, fractions, mass_warning),
        "limitations": LIMITATIONS,
        "explanation": _explain(suitability, kinetics, scenarios, confidence, arsenic),
        "literature": LITERATURE,
    }
