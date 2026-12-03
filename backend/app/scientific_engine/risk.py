"""Экологический скрининг по отдельным элементам (не юридическое заключение).

Методика: коэффициент концентрации CF = C / B и индекс геоаккумуляции
Igeo = log2(C / (1.5·B)) (Müller, 1969), где B — геохимический фон.
Объединение Igeo в три скрининговые категории — соглашение платформы.
"""

import math

from .references import UCC_BACKGROUND
from .types import RegulatoryReference
from .units import RISK_METALS

CATEGORY_ORDER = {"insufficient": -1, "low": 0, "moderate": 1, "elevated": 2}
CATEGORY_LABELS = {
    "low": "Низкий скрининговый",
    "moderate": "Умеренный",
    "elevated": "Повышенный",
    "insufficient": "Недостаточно данных",
}
METHODOLOGY = (
    "CF = C/B; Igeo = log2(C/(1.5·B)) по Müller (1969). Фон B — верхняя континентальная кора "
    "(Rudnick & Gao, 2003). Категории платформы: Igeo < 1 — низкий; 1 ≤ Igeo < 3 — умеренный; "
    "Igeo ≥ 3 — повышенный. Элементы оцениваются раздельно; категория объекта равна наибольшей "
    "из категорий элементов. Оценка не учитывает подвижность, пути воздействия и локальный фон."
)


def geoaccumulation_index(concentration: float, background: float) -> float | None:
    if concentration <= 0 or background <= 0:
        return None
    return math.log2(concentration / (1.5 * background))


def categorize(concentration: float, background: float) -> str:
    igeo = geoaccumulation_index(concentration, background)
    if igeo is None or igeo < 1:
        return "low"
    return "moderate" if igeo < 3 else "elevated"


def assess_environmental_risk(
    concentrations: dict[str, float | None],
    regulatory: list[RegulatoryReference] | None = None,
) -> dict:
    regulatory = regulatory or []
    rows = []
    for metal in RISK_METALS:
        value = concentrations.get(metal)
        ref = UCC_BACKGROUND[metal]
        norms = [
            {
                "name": r.name,
                "value_mg_kg": r.value_mg_kg,
                "source": r.source,
                "effective_date": r.effective_date,
                "ratio": None if value is None else value / r.value_mg_kg,
                "exceeded": None if value is None else value > r.value_mg_kg,
            }
            for r in regulatory
            if r.metal == metal
        ]
        row = {
            "metal": metal,
            "concentration_mg_kg": value,
            "reference_mg_kg": ref.value_mg_kg,
            "reference_kind": "geochemical_background",
            "reference_source": ref.source,
            "reference_date": ref.effective_date,
            "ratio": None,
            "igeo": None,
            "category": "insufficient",
            "regulatory": norms,
            "regulatory_note": None if norms else "Официальный норматив для элемента в базу не загружен.",
        }
        if value is not None:
            row["ratio"] = value / ref.value_mg_kg
            row["igeo"] = geoaccumulation_index(value, ref.value_mg_kg)
            row["category"] = categorize(value, ref.value_mg_kg)
        row["category_label"] = CATEGORY_LABELS[row["category"]]
        rows.append(row)

    measured = [r for r in rows if r["category"] != "insufficient"]
    missing = [r["metal"] for r in rows if r["category"] == "insufficient"]
    if not measured:
        overall = "insufficient"
    else:
        overall = max((r["category"] for r in measured), key=CATEGORY_ORDER.__getitem__)
        # «Низкий» при неполном наборе элементов — необоснованный вывод.
        if overall == "low" and missing:
            overall = "insufficient"
    drivers = [r["metal"] for r in measured if r["category"] == overall]
    return {
        "metals": rows,
        "overall_category": overall,
        "overall_label": CATEGORY_LABELS[overall],
        "drivers": drivers,
        "missing_metals": missing,
        "methodology": METHODOLOGY,
        "disclaimer": "Экологический скрининг. Не является санитарно-эпидемиологическим или юридическим заключением.",
    }
