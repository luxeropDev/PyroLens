"""Опубликованные справочные величины и литература. Ничего здесь не является нормативом РК."""

from .types import BackgroundReference

_UCC_SOURCE = (
    "Rudnick R.L., Gao S. (2003). Composition of the Continental Crust. "
    "Treatise on Geochemistry. DOI: 10.1016/B0-08-043751-6/03016-4 (верхняя континентальная кора)"
)
_UCC_NOTE = "Глобальный геохимический фон. Не является локальным фоном или санитарным нормативом."

UCC_BACKGROUND: dict[str, BackgroundReference] = {
    metal: BackgroundReference(
        metal=metal, value_mg_kg=value, source=_UCC_SOURCE, effective_date="2003", note=_UCC_NOTE
    )
    for metal, value in {"Cu": 28.0, "Zn": 67.0, "Pb": 17.0, "Cd": 0.09, "As": 4.8}.items()
}

LITERATURE = [
    {
        "id": "jones-santini-2023",
        "citation": "Jones S., Santini J.M. (2023). Mechanisms of bioleaching: iron and sulfur "
        "oxidation by acidophilic microorganisms. Essays in Biochemistry, 67, 685–699.",
        "doi": "10.1042/EBC20220257",
    },
    {
        "id": "tonietti-2024",
        "citation": "Tonietti L., Esposito M., Cascone M., et al., Giovannelli D. (2024). Unveiling the "
        "Bioleaching Versatility of Acidithiobacillus ferrooxidans. Microorganisms, 12, 2407.",
        "doi": "10.3390/microorganisms12122407",
    },
    {
        "id": "sarkodie-2022",
        "citation": "Sarkodie E.K., Jiang L., Li K., et al. (2022). A review on the bioleaching of toxic "
        "metal(loid)s from contaminated soil: Insight into the mechanism of action and the role of "
        "influencing factors. Frontiers in Microbiology, 13.",
        "doi": "10.3389/fmicb.2022.1049277",
    },
    {
        "id": "rudnick-gao-2003",
        "citation": "Rudnick R.L., Gao S. (2003). Composition of the Continental Crust. "
        "Treatise on Geochemistry.",
        "doi": "10.1016/B0-08-043751-6/03016-4",
    },
]
