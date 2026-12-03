"""Четыре сценария: baseline, bioleaching, mycoremediation, combined.

Каждый сценарий даёт две согласованные границы («low» и «high») огибающей, а в
калиброванном режиме — дополнительно «mid». Материальный баланс выполняется в каждой.
"""

import math

from .kinetics import first_order_conversion
from .mass_balance import MetalBalance, build_balance
from .mycoremediation import immobilized_kg
from .suitability import HOSTS, sulfide_status
from .types import SimulationInput
from .units import METALS, contained_mass_kg

SCENARIOS = ("baseline", "bioleaching", "mycoremediation", "combined")
SCENARIO_NAMES = {
    "baseline": "Базовый (без воздействия)",
    "bioleaching": "Биовыщелачивание",
    "mycoremediation": "Микоремедиация",
    "combined": "Комбинированный",
}
DEFAULT_TARGETS = ("Cu", "Zn", "Cd")
# Предположение сценария о доступной доле целевой фазы, когда измерений нет.
ILLUSTRATIVE_AVAILABILITY_HIGH = 0.7
ILLUSTRATIVE_AVAILABILITY_LOW_CONFIRMED = 0.1
ROUND_STEP = 0.05


def _round_outward(value: float, bound: str) -> float:
    """Иллюстративные доли округляются наружу до 5 %, чтобы не создавать ложную точность."""
    steps = value / ROUND_STEP
    rounded = (math.floor(steps + 1e-9) if bound == "low" else math.ceil(steps - 1e-9)) * ROUND_STEP
    return min(max(round(rounded, 4), 0.0), 1.0)


def mobilization_fractions(inp: SimulationInput, kinetics: dict) -> dict[str, dict]:
    sulfides = sulfide_status(inp)
    ph = inp.chemistry.ph
    result: dict[str, dict] = {}
    for metal in METALS:
        if getattr(inp.chemistry, metal) is None:
            continue
        user = inp.availability.get(metal)
        if sulfides == "no":
            result[metal] = _not_modelled("Сульфидный механизм не применим (сульфиды отсутствуют).", zero=True)
            continue
        if metal == "Pb" and user is None:
            result[metal] = _not_modelled(
                "Pb не моделируется: в сульфатной среде ожидается переход в малорастворимые фазы."
            )
            continue
        if metal not in DEFAULT_TARGETS and user is None:
            reason = {
                "As": "Количество мобилизуемого As не рассчитывается без измеренной доступной фазы; см. модуль риска As.",
                "Fe": "Fe участвует в окислительном цикле и переосаждается; извлечение не моделируется.",
            }[metal]
            result[metal] = _not_modelled(reason)
            continue

        host_confirmed = bool(HOSTS[metal] & set(inp.mineralogy))
        if user is not None:
            a_low, a_high, basis = user.low, user.high, user.source
        else:
            a_low = ILLUSTRATIVE_AVAILABILITY_LOW_CONFIRMED if host_confirmed else 0.0
            a_high = ILLUSTRATIVE_AVAILABILITY_HIGH
            basis = "Предположение сценария (не измерение)" + (
                "" if host_confirmed else "; минерал-носитель не подтверждён, нижняя граница 0"
            )
        # Не подтверждены сульфиды, неизвестен или неблагоприятен pH — нулевой эффект не исключён.
        zero_possible = sulfides == "unknown" or ph is None or ph > 4.5
        if zero_possible:
            a_low = 0.0

        t = inp.duration_days
        fraction = {
            "low": a_low * first_order_conversion(kinetics["k_low"], t),
            "high": a_high * first_order_conversion(kinetics["k_high"], t),
        }
        if kinetics["mode"] == "calibrated":
            fraction["mid"] = (a_low + a_high) / 2 * first_order_conversion(kinetics["k_mid"], t)
            if zero_possible:
                fraction["low"] = 0.0
        else:
            fraction = {b: _round_outward(v, b) for b, v in fraction.items()}
        result[metal] = {
            "modelled": True,
            "fraction": fraction,
            "availability": {"low": a_low, "high": a_high, "basis": basis},
            "host_mineral_confirmed": host_confirmed,
            "note": None,
        }
    return result


def _not_modelled(reason: str, zero: bool = False) -> dict:
    return {
        "modelled": False,
        "fraction": None,
        "availability": None,
        "host_mineral_confirmed": False,
        "note": reason,
        "zero_by_mechanism": zero,
    }


def _bounds(inp: SimulationInput) -> list[str]:
    return ["low", "mid", "high"] if inp.kinetics.mode == "calibrated" else ["low", "high"]


def _pick(rng, bound: str) -> float:
    if rng is None:
        return 0.0
    if bound == "mid":
        return (rng.low + rng.high) / 2
    return getattr(rng, bound)


def run_scenario(name: str, inp: SimulationInput, dry_t: float, fractions: dict[str, dict]) -> dict:
    leaching = name in ("bioleaching", "combined")
    stabilizing = name in ("mycoremediation", "combined")
    metals: dict[str, dict] = {}
    for metal in METALS:
        concentration = getattr(inp.chemistry, metal)
        if concentration is None:
            continue
        initial = contained_mass_kg(concentration, dry_t)
        info = fractions[metal]
        modelled = (info["modelled"] or info.get("zero_by_mechanism", False)) if leaching else True
        cases: dict[str, dict] = {}
        for bound in _bounds(inp):
            mob = info["fraction"][bound] if leaching and info["modelled"] else 0.0
            balance: MetalBalance = build_balance(
                initial,
                mob,
                # «low» — пессимистичный для извлечения вариант: мало выделено, много неучтено.
                unaccounted_fraction=_pick(
                    inp.unaccounted_fraction, {"low": "high", "high": "low", "mid": "mid"}[bound]
                ),
                recovery_efficiency=_pick(inp.recovery_efficiency, bound),
            )
            case = balance.to_dict()
            case["mobilized_kg"] = balance.mobilized_kg
            case["mobilized_fraction"] = mob
            immob = None
            if stabilizing:
                # Для микосценария используется границы предположения; «mid» — среднее.
                if bound == "mid" and inp.myco:
                    immob = (immobilized_kg(inp, balance.residual_kg, "low")
                             + immobilized_kg(inp, balance.residual_kg, "high")) / 2
                else:
                    immob = immobilized_kg(inp, balance.residual_kg, bound if bound != "mid" else "low")
            case["immobilized_in_residual_kg"] = immob
            cases[bound] = case
        metals[metal] = {
            "initial_kg": initial,
            "mobilization_modelled": modelled,
            "note": info["note"] if leaching else None,
            "cases": cases,
        }

    totals = {}
    for bound in _bounds(inp):
        keys = ("initial_kg", "residual_kg", "dissolved_kg", "recovered_kg", "unaccounted_kg", "mobilized_kg")
        total = {k: sum(m["cases"][bound][k] for m in metals.values()) for k in keys}
        immob = [m["cases"][bound]["immobilized_in_residual_kg"] for m in metals.values()]
        total["immobilized_in_residual_kg"] = None if not stabilizing or inp.myco is None else sum(immob)
        # Fe — матричный элемент; без него видны целевые и токсичные элементы.
        non_fe = [m["cases"][bound] for k, m in metals.items() if k != "Fe"]
        for k in keys:
            total[f"{k[:-3]}_excl_fe_kg"] = sum(c[k] for c in non_fe)
        totals[bound] = total

    return {
        "key": name,
        "name": SCENARIO_NAMES[name],
        "metals": metals,
        "totals": totals,
        "recovery_defined": leaching and inp.recovery_efficiency is not None,
        "immobilization_defined": stabilizing and inp.myco is not None,
        "secondary_risk": _secondary_risk(name, inp),
        "data_needed": _data_needed(name, inp),
    }


def _secondary_risk(name: str, inp: SimulationInput) -> dict:
    sulfides = sulfide_status(inp)
    reasons: list[str] = []
    if name == "baseline":
        level = "unknown" if sulfides == "unknown" else ("moderate" if sulfides == "yes" else "low")
        if sulfides == "yes":
            reasons.append("Природное окисление сульфидов может формировать кислый дренаж; в модели не рассчитывается.")
        if sulfides == "unknown":
            reasons.append("Наличие сульфидов неизвестно.")
    elif name in ("bioleaching", "combined"):
        if sulfides == "no":
            level = "low"
            reasons.append("Механизм мобилизации не применим.")
        else:
            level = "elevated"
            reasons.append("Перевод металлов в раствор создаёт кислые металлоносные растворы, требующие контроля.")
            if (inp.chemistry.As or 0) > 0:
                reasons.append("Присутствует As: возможна его совместная мобилизация.")
            if name == "combined":
                reasons.append("Стабилизация остатка не устраняет риск от растворённой фазы.")
    else:
        level = "moderate"
        reasons.append("Возможно повторное высвобождение связанных металлов при изменении условий.")
    labels = {"low": "Низкий", "moderate": "Умеренный", "elevated": "Повышенный", "unknown": "Не определён"}
    return {"level": level, "label": labels[level], "reasons": reasons}


def _data_needed(name: str, inp: SimulationInput) -> list[str]:
    need: list[str] = []
    if not inp.mineralogy:
        need.append("Количественный минералогический анализ.")
    if not inp.data_verified:
        need.append("Верификация химических анализов аккредитованной лабораторией.")
    if name in ("bioleaching", "combined"):
        if inp.kinetics.mode != "calibrated":
            need.append("Экспериментальная калибровка эффективной константы скорости.")
        if not inp.availability:
            need.append("Определение доступной фазы металлов (фазовый анализ, последовательные экстракции).")
        if inp.recovery_efficiency is None:
            need.append("Данные об эффективности выделения металлов из раствора.")
        need.append("Оценка кислотно-основного баланса материала.")
    if name in ("mycoremediation", "combined"):
        if inp.myco is None:
            need.append("Подвижная фракция металлов и экспериментальные данные об иммобилизации.")
        need.append("Проверка устойчивости связанных форм к повторному высвобождению.")
    if name == "baseline":
        need.append("Мониторинг дренажных и поверхностных вод (mg/L) и пылевого переноса.")
    if (inp.chemistry.As or 0) > 0 and not inp.arsenic.speciation_known:
        need.append("Спецификация мышьяка.")
    return need
