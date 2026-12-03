"""Качественная оценка предпосылок для сульфидного биовыщелачивания.

Правила — скрининговые соглашения платформы. Балльные «проценты пригодности» не вычисляются.
"""

from .types import SimulationInput

SULFIDE_MINERALS = {
    "pyrite", "pyrrhotite", "chalcopyrite", "chalcocite",
    "covellite", "sphalerite", "galena", "arsenopyrite",
}
HOSTS = {
    "Cu": {"chalcopyrite", "chalcocite", "covellite"},
    "Zn": {"sphalerite"},
    "Cd": {"sphalerite"},
    "As": {"arsenopyrite"},
    "Pb": {"galena"},
    "Fe": {"pyrite", "pyrrhotite"},
}
LABELS = {
    "not_applicable": "Не применимо",
    "insufficient_data": "Недостаточно данных",
    "limited": "Ограниченные предпосылки",
    "conditional": "Условные предпосылки, требуется проверка",
    "promising": "Есть предпосылки для лабораторной проверки",
}


def sulfide_status(inp: SimulationInput) -> str:
    if inp.sulfides_present == "no" or inp.chemistry.sulfide_sulfur_pct == 0:
        return "no"
    if (
        inp.sulfides_present == "yes"
        or SULFIDE_MINERALS & set(inp.mineralogy)
        or (inp.chemistry.sulfide_sulfur_pct or 0) > 0
    ):
        return "yes"
    return "unknown"


def assess_suitability(inp: SimulationInput) -> dict:
    factors: list[dict] = []

    def add(name: str, status: str, comment: str) -> None:
        factors.append({"factor": name, "status": status, "comment": comment})

    sulfides = sulfide_status(inp)
    add(
        "Сульфидные минералы",
        {"yes": "favorable", "no": "limiting", "unknown": "unknown"}[sulfides],
        {
            "yes": "Сульфидная фаза заявлена: механизмы окисления Fe²⁺ и серы потенциально применимы.",
            "no": "Без сульфидов механизм сульфидного биовыщелачивания не применим.",
            "unknown": "Наличие сульфидов не установлено.",
        }[sulfides],
    )

    s = inp.chemistry.sulfide_sulfur_pct
    add(
        "Сульфидная сера",
        "unknown" if s is None else ("favorable" if s > 0 else "limiting"),
        "Не измерена." if s is None else f"{s:g} %. Доступность для окисления не определяется этим значением.",
    )

    ph = inp.chemistry.ph
    if ph is None:
        add("pH", "unknown", "Не измерен.")
    elif ph < 1:
        add("pH", "limiting", "Крайне кислая среда может угнетать микроорганизмы.")
    elif ph <= 3:
        add("pH", "favorable", "Кислая область, характерная для ацидофилов (A. ferrooxidans).")
    elif ph <= 4.5:
        add("pH", "conditional", "Выше типичной для ацидофилов области; поведение требует экспериментальной проверки.")
    else:
        add("pH", "limiting", "Среда неблагоприятна для ацидофилов; буферная ёмкость материала неизвестна.")

    if not inp.mineralogy:
        add("Минералогия", "unknown", "Не задана: выводы о доступности металлов ограничены.")
    else:
        add("Минералогия", "favorable", "Минеральный состав указан пользователем; количественные соотношения не учитываются.")
        if "carbonates" in inp.mineralogy:
            add("Карбонаты", "limiting", "Нейтрализующая способность может препятствовать поддержанию кислой среды.")
        if "chalcopyrite" in inp.mineralogy:
            add("Халькопирит", "conditional", "Известен медленной кинетикой и пассивацией поверхности.")
        if "galena" in inp.mineralogy:
            add("Галенит", "conditional", "Pb в сульфатной системе склонен переходить в малорастворимый сульфат.")

    fe = inp.chemistry.Fe
    add(
        "Железо",
        "unknown" if fe is None else "conditional",
        "Не измерено." if fe is None else "Общее Fe измерено; доступность Fe²⁺ по общему содержанию не определяется.",
    )
    add("Токсичность и массообмен", "unknown", "Платформа их не оценивает: требуются лабораторные испытания.")

    targets = [m for m in ("Cu", "Zn", "Cd") if (getattr(inp.chemistry, m) or 0) > 0]
    limiting = sum(f["status"] == "limiting" for f in factors)

    if sulfides == "no":
        category = "not_applicable"
    elif sulfides == "unknown" or ph is None or not targets:
        category = "insufficient_data"
    elif limiting >= 2:
        category = "limited"
    elif limiting == 1 or not inp.mineralogy or any(
        f["status"] == "conditional" and f["factor"] in ("pH", "Халькопирит") for f in factors
    ):
        category = "conditional"
    else:
        category = "promising"

    return {
        "category": category,
        "label": LABELS[category],
        "factors": factors,
        "target_metals": targets,
        "disclaimer": "Расчётная скрининговая оценка. Не является результатом лабораторных испытаний.",
    }
