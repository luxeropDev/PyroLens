"""Оценка неопределённости.

Уверенность — прозрачный чек-лист полноты данных, а не статистическая достоверность.
Monte Carlo выполняется только по распределениям, явно заданным пользователем
(относительная стандартная неопределённость лабораторного измерения / массы).
"""

import random

from .types import SimulationInput
from .units import METALS, contained_mass_kg

LEVELS = ["very_low", "low", "medium", "high"]
LABELS = {"very_low": "Очень низкий", "low": "Низкий", "medium": "Средний", "high": "Высокий"}
MC_SAMPLES = 4000
MC_SEED = 20240101


def assess_confidence(inp: SimulationInput) -> dict:
    host_ranges_measured = bool(inp.availability)
    criteria = [
        ("Данные анализа верифицированы", inp.data_verified),
        ("Указан лабораторный источник", bool(inp.lab_source)),
        ("Указана дата измерения", inp.measurement_date is not None),
        ("Задана минералогия", bool(inp.mineralogy)),
        ("Измерена сульфидная сера", inp.chemistry.sulfide_sulfur_pct is not None),
        ("Кинетика калибрована", inp.kinetics.mode == "calibrated"),
        ("Задана доступная фаза металлов", host_ranges_measured),
        ("Известна спецификация As", inp.arsenic.speciation_known),
        ("Задана погрешность измерений", inp.concentration_rsd_pct is not None),
    ]
    met = sum(ok for _, ok in criteria)
    level = 0 if met <= 3 else 1 if met <= 5 else 2 if met <= 7 else 3

    caps: list[str] = []

    def cap(maximum: int, reason: str) -> None:
        nonlocal level
        caps.append(reason)
        level = min(level, maximum)

    if inp.is_synthetic:
        cap(0, "Использованы синтетические (DEMO) данные.")
    if not inp.mineralogy:
        cap(0, "Минералогия не задана: выводы о извлечении ограничены.")
    if inp.kinetics.mode != "calibrated":
        cap(1, "Кинетические параметры не калиброваны.")
    if not host_ranges_measured:
        cap(1, "Доступная фаза металлов задана только сценарным предположением.")
    if not inp.data_verified:
        cap(2, "Данные не верифицированы.")
    if inp.data_confidence in ("low", "unknown"):
        cap(1, "Достоверность исходных данных низкая или не указана.")

    sources = [
        {
            "source": "Лабораторные измерения",
            "status": "quantified" if inp.concentration_rsd_pct else "unquantified",
            "comment": f"Относительная стандартная неопределённость {inp.concentration_rsd_pct:g} %."
            if inp.concentration_rsd_pct else "Погрешность не задана и в расчёт не включена.",
        },
        {
            "source": "Минералогия",
            "status": "qualitative" if inp.mineralogy else "missing",
            "comment": "Перечень минералов без количественных долей." if inp.mineralogy else "Данных нет.",
        },
        {
            "source": "Параметры кинетики",
            "status": "quantified" if inp.kinetics.mode == "calibrated" else "assumed",
            "comment": "Диапазон калибровки пользователя." if inp.kinetics.mode == "calibrated"
            else "Сценарный диапазон; статистического смысла не имеет.",
        },
        {
            "source": "Коэффициенты сорбции / иммобилизации",
            "status": "assumed" if inp.myco else "missing",
            "comment": "Предположения пользователя." if inp.myco else "Не заданы.",
        },
    ]
    key = LEVELS[level]
    return {
        "level": key,
        "label": LABELS[key],
        "criteria": [{"name": n, "met": bool(ok)} for n, ok in criteria],
        "criteria_met": met,
        "criteria_total": len(criteria),
        "caps": caps,
        "sources": sources,
        "note": "Уровень уверенности — экспертный чек-лист полноты данных, не доверительная вероятность.",
    }


def monte_carlo_initial_mass(inp: SimulationInput, samples: int = MC_SAMPLES) -> dict | None:
    """Распространение только измерительной неопределённости на исходную содержащуюся массу."""
    if inp.concentration_rsd_pct is None:
        return None
    rng = random.Random(MC_SEED)
    c_rsd = inp.concentration_rsd_pct / 100
    m_rsd = (inp.mass_rsd_pct or 0) / 100
    moisture = inp.chemistry.moisture_pct if inp.mass_basis == "wet" else None
    dry_factor = 1 - (moisture or 0) / 100
    mass_draws = [max(rng.gauss(inp.material_mass_t, inp.material_mass_t * m_rsd), 0) for _ in range(samples)]
    result = {}
    for metal in METALS:
        value = getattr(inp.chemistry, metal)
        if value is None:
            continue
        draws = sorted(
            contained_mass_kg(min(max(rng.gauss(value, value * c_rsd), 0), 1e6), m * dry_factor)
            for m in mass_draws
        )
        result[metal] = {
            "p5_kg": draws[int(0.05 * (samples - 1))],
            "p50_kg": draws[int(0.50 * (samples - 1))],
            "p95_kg": draws[int(0.95 * (samples - 1))],
        }
    return {
        "samples": samples,
        "seed": MC_SEED,
        "assumption": "Нормальные распределения (усечённые в нуле) с заданной пользователем относительной "
        "стандартной неопределённостью. Кинетика и доступность в Monte Carlo не входят.",
        "initial_mass": result,
    }
