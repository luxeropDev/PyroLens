"""Микоремедиация: биосорбция, биоаккумуляция, иммобилизация, изменение подвижности.

Грибной мицелий не уничтожает тяжёлые металлы: связанный металл остаётся в системе.
Универсальных эффективностей платформа не задаёт.
"""

from .types import SimulationInput

LIMITATIONS = [
    "Связанный металл остаётся в системе (биомасса или субстрат) и может высвободиться повторно.",
    "Результат зависит от химической формы металла, pH, состава субстрата и биодоступности.",
    "Универсальные коэффициенты эффективности грибов отсутствуют и не используются.",
]


def immobilized_kg(inp: SimulationInput, solid_residual_kg: float, bound: str) -> float | None:
    """Масса, условно переведённая в менее подвижное состояние (остаётся в твёрдой системе)."""
    if inp.myco is None:
        return None
    labile = getattr(inp.myco.labile_fraction, bound)
    immob = getattr(inp.myco.immobilized_fraction, bound)
    return max(solid_residual_kg, 0.0) * labile * immob


def assess_stabilization(inp: SimulationInput) -> dict:
    ph = inp.chemistry.ph
    factors: list[str] = []
    if ph is None:
        category, label = "insufficient_data", "Недостаточно данных"
        factors.append("pH не измерен.")
    elif ph < 4 or ph > 9:
        category, label = "limited", "Ограниченный без изменения условий среды"
        factors.append("Экстремальные значения pH ограничивают биологические системы и повышают подвижность части элементов.")
    else:
        category, label = "uncertain", "Не определён, требуется экспериментальная проверка"
        factors.append("pH не исключает биологическую стабилизацию, но не подтверждает её.")
    if inp.myco is None:
        factors.append("Данные о подвижной фракции и иммобилизации не заданы: количественная оценка не выполняется.")
    else:
        factors.append("Использованы предположения пользователя об иммобилизации (см. раздел предположений).")
        if category == "uncertain":
            category, label = "conditional", "Условный, по заданным предположениям"
    return {"category": category, "label": label, "factors": factors, "limitations": LIMITATIONS}
