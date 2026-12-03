"""Кинетика первого порядка: X(t) = 1 − exp(−k_eff·t).

X(t) — доля превращения ДОСТУПНОЙ целевой фазы, а не степень извлечения металла.
k_eff берётся только из явно заданного сценарного набора или из калибровки.
Он никогда не выводится из pH или концентраций.
"""

import math

from .types import Kinetics

ILLUSTRATIVE_LABEL = "Иллюстративная модель, не валидированная для данного объекта"

# Намеренно широкие сценарные наборы (1/сут). Это НЕ литературные и НЕ измеренные константы.
ILLUSTRATIVE_SETS: dict[str, tuple[float, float, str]] = {
    "slow": (0.001, 0.005, "Иллюстративный набор «медленная кинетика»"),
    "moderate": (0.005, 0.02, "Иллюстративный набор «умеренная кинетика»"),
    "wide": (0.001, 0.05, "Иллюстративный набор «широкая огибающая»"),
}


def first_order_conversion(k_per_day: float, t_days: float) -> float:
    if k_per_day < 0 or t_days < 0:
        raise ValueError("k и t не могут быть отрицательными")
    return min(max(-math.expm1(-k_per_day * t_days), 0.0), 1.0)


def resolve_kinetics(kinetics: Kinetics) -> dict:
    if kinetics.mode == "calibrated":
        return {
            "mode": "calibrated",
            "k_low": kinetics.k_low,
            "k_mid": kinetics.k_mid,
            "k_high": kinetics.k_high,
            "source": kinetics.source,
            "label": "Параметры калибровки, указанные пользователем. Платформа их не верифицирует.",
        }
    low, high, name = ILLUSTRATIVE_SETS[kinetics.illustrative_set]
    return {
        "mode": "illustrative",
        "set": kinetics.illustrative_set,
        "k_low": low,
        "k_mid": None,
        "k_high": high,
        "source": f"{name}. Сценарное предположение платформы.",
        "label": ILLUSTRATIVE_LABEL,
    }


def conversion_curve(resolved: dict, duration_days: float, points: int = 25) -> list[dict]:
    curve = []
    for i in range(points):
        t = duration_days * i / (points - 1)
        row = {
            "t_days": round(t, 2),
            "x_low": first_order_conversion(resolved["k_low"], t),
            "x_high": first_order_conversion(resolved["k_high"], t),
        }
        if resolved.get("k_mid"):
            row["x_mid"] = first_order_conversion(resolved["k_mid"], t)
        curve.append(row)
    return curve
