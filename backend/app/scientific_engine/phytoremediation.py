"""Фиторемедиация: качественная характеристика трёх разных механизмов. Растения не назначаются."""

from .types import SimulationInput


def describe_phytoremediation(inp: SimulationInput) -> dict:
    acidic = inp.chemistry.ph is not None and inp.chemistry.ph < 4
    return {
        "approaches": [
            {
                "key": "phytoextraction",
                "name": "Фитоэкстракция",
                "removes_contaminant": True,
                "comment": "Перенос элемента в надземную биомассу. Эффект появляется только при удалении и "
                "безопасном обращении с биомассой; масштаб не оценивается без полевых данных.",
            },
            {
                "key": "phytostabilization",
                "name": "Фитостабилизация",
                "removes_contaminant": False,
                "comment": "Снижение подвижности и пылевого/водного переноса. Загрязнитель НЕ удаляется.",
            },
            {
                "key": "rhizofiltration",
                "name": "Ризофильтрация",
                "removes_contaminant": True,
                "comment": "Поглощение из водной фазы корнями; относится к водным потокам, а не к твёрдым отходам.",
            },
        ],
        "constraints": (["Кислая реакция материала — существенное ограничение для растительности."] if acidic else [])
        + ["Подбор растений требует данных об устойчивости и региональной пригодности; платформа его не выполняет."],
    }
