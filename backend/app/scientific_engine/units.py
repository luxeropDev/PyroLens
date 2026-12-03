"""Согласованные единицы измерения.

Твёрдый материал: mg/kg (= g/t). Растворы: mg/L. Они никогда не смешиваются.
Массы металлов: кг. Массы материала: тонны.
"""

METALS = ("Fe", "Cu", "Zn", "Pb", "Cd", "As")
RISK_METALS = ("Pb", "Zn", "Cd", "As", "Cu")
MAX_MG_PER_KG = 1_000_000.0


def mg_per_kg_to_g_per_kg(value: float) -> float:
    return value * 0.001


def contained_mass_kg(concentration_mg_kg: float, dry_mass_t: float) -> float:
    """M = C · m.  mg/kg · t = g, поэтому делим на 1000 для получения кг."""
    if concentration_mg_kg < 0:
        raise ValueError("Концентрация не может быть отрицательной")
    if concentration_mg_kg > MAX_MG_PER_KG:
        raise ValueError("Концентрация не может превышать 1 000 000 mg/kg")
    if dry_mass_t < 0:
        raise ValueError("Масса материала не может быть отрицательной")
    return concentration_mg_kg * dry_mass_t / 1000.0


def dry_mass_t(mass_t: float, basis: str, moisture_pct: float | None) -> tuple[float, str | None]:
    """Сухая масса материала. Концентрации считаются отнесёнными к сухому веществу."""
    if mass_t < 0:
        raise ValueError("Масса материала не может быть отрицательной")
    if basis == "dry":
        return mass_t, None
    if basis != "wet":
        raise ValueError("Неизвестный базис массы")
    if moisture_pct is None:
        return mass_t, (
            "Влажность не указана: сухая масса принята равной заданной. "
            "Содержащиеся массы металлов следует считать оценкой сверху."
        )
    if not 0 <= moisture_pct < 100:
        raise ValueError("Влажность должна быть в диапазоне [0, 100) %")
    return mass_t * (1 - moisture_pct / 100.0), None
