"""Отдельный модуль скрининга риска мобилизации мышьяка.

Различаются: общее содержание As (mg/kg), химическая форма, подвижная фракция
и концентрация в растворе (mg/L). Эти величины не пересчитываются друг в друга.
"""

from .references import UCC_BACKGROUND
from .risk import geoaccumulation_index
from .suitability import sulfide_status
from .types import SimulationInput

LABELS = {
    "not_assessable": "Не может быть оценён",
    "low": "Низкий скрининговый",
    "moderate": "Умеренный потенциал",
    "elevated": "Повышенный потенциал",
}
FE_MOLAR, AS_MOLAR = 55.845, 74.922


def assess_arsenic(inp: SimulationInput) -> dict:
    total = inp.chemistry.As
    info = inp.arsenic
    factors: list[str] = []
    limitations: list[str] = []

    if not info.speciation_known:
        limitations.append("Химическая форма (спецификация) As неизвестна: подвижность и токсичность не оцениваются.")
    if info.labile_fraction is None:
        limitations.append("Подвижная фракция As не измерена (нужны выщелачивающие или последовательные экстракции).")
    if info.dissolved_mg_l is None:
        limitations.append("Концентрация As в растворе не измерена.")
    limitations.append("Снижение содержания металла в твёрдой фазе не означает обезвреживания материала.")

    igeo = None if total is None else geoaccumulation_index(total, UCC_BACKGROUND["As"].value_mg_kg)
    arsenopyrite = "arsenopyrite" in inp.mineralogy
    sulfides = sulfide_status(inp)

    if total is None:
        level = "not_assessable"
        factors.append("Общее содержание As не измерено.")
    else:
        if total == 0:
            factors.append("As не обнаружен по введённым данным; проверьте предел обнаружения метода.")
        if arsenopyrite:
            factors.append("Указан арсенопирит: окисление сульфида способно переводить As в раствор.")
        if sulfides == "yes":
            factors.append("Окисление сульфидов может высвобождать As, связанный с сульфидной матрицей.")
        ph = inp.chemistry.ph
        if ph is not None and (ph < 3 or ph > 8):
            factors.append("pH вне околонейтральной области: возможна десорбция As или растворение фаз-носителей.")
        if igeo is not None and igeo >= 3:
            factors.append("Общее содержание As существенно выше геохимического фона.")

        if total > 0 and (arsenopyrite or (igeo is not None and igeo >= 3)):
            level = "elevated"
        elif (igeo is not None and igeo >= 1) or (total > 0 and sulfides != "no"):
            level = "moderate"
        else:
            level = "low"

    fe_as = None
    if total and inp.chemistry.Fe is not None:
        fe_as = (inp.chemistry.Fe / FE_MOLAR) / (total / AS_MOLAR)

    return {
        "level": level,
        "label": LABELS[level],
        "total_mg_kg": total,
        "igeo": igeo,
        "speciation_known": info.speciation_known,
        "speciation_note": info.speciation_note,
        "labile_fraction": info.labile_fraction,
        "dissolved_mg_l": info.dissolved_mg_l,
        "fe_as_molar_ratio": fe_as,
        "fe_as_note": "Информационный показатель по общим содержаниям; не доказывает связывание As с железом.",
        "factors": factors,
        "limitations": limitations,
    }
