"""Входные типы научного ядра (Pydantic v2). Ядро не зависит от API и БД."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .units import MAX_MG_PER_KG

Mineral = Literal[
    "pyrite",
    "pyrrhotite",
    "chalcopyrite",
    "chalcocite",
    "covellite",
    "sphalerite",
    "galena",
    "arsenopyrite",
    "iron_oxides",
    "carbonates",
    "silicates",
]
MetalName = Literal["Fe", "Cu", "Zn", "Pb", "Cd", "As"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Range(Strict):
    """Диапазон доли [0..1] с обязательным указанием основания."""

    low: float = Field(ge=0, le=1)
    high: float = Field(ge=0, le=1)
    source: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _order(self):
        if self.low > self.high:
            raise ValueError("Нижняя граница диапазона больше верхней")
        return self


class Chemistry(Strict):
    ph: float | None = Field(default=None, ge=0, le=14)
    Fe: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    Cu: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    Zn: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    Pb: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    Cd: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    As: float | None = Field(default=None, ge=0, le=MAX_MG_PER_KG)
    sulfide_sulfur_pct: float | None = Field(default=None, ge=0, le=100)
    moisture_pct: float | None = Field(default=None, ge=0, lt=100)

    @model_validator(mode="after")
    def _total(self):
        total = sum(getattr(self, m) or 0 for m in ("Fe", "Cu", "Zn", "Pb", "Cd", "As"))
        if total > MAX_MG_PER_KG:
            raise ValueError("Сумма концентраций превышает 1 000 000 mg/kg")
        return self


class ArsenicInfo(Strict):
    speciation_known: bool = False
    speciation_note: str | None = Field(default=None, max_length=500)
    labile_fraction: float | None = Field(default=None, ge=0, le=1)
    dissolved_mg_l: float | None = Field(default=None, ge=0, le=1_000_000)


class Kinetics(Strict):
    mode: Literal["illustrative", "calibrated"] = "illustrative"
    illustrative_set: Literal["slow", "moderate", "wide"] = "wide"
    k_low: float | None = Field(default=None, gt=0, le=10)
    k_mid: float | None = Field(default=None, gt=0, le=10)
    k_high: float | None = Field(default=None, gt=0, le=10)
    source: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def _calibration(self):
        if self.mode == "calibrated":
            if self.k_low is None or self.k_mid is None or self.k_high is None:
                raise ValueError("Для калиброванного режима нужны k_low, k_mid и k_high (1/сут)")
            if not self.k_low <= self.k_mid <= self.k_high:
                raise ValueError("Требуется k_low ≤ k_mid ≤ k_high")
            if not self.source or len(self.source.strip()) < 5:
                raise ValueError("Для калиброванного режима укажите источник калибровки")
        return self


class MycoAssumption(Strict):
    labile_fraction: Range
    immobilized_fraction: Range


class SimulationInput(Strict):
    material_mass_t: float = Field(gt=0, le=1e12)
    mass_basis: Literal["wet", "dry"] = "wet"
    waste_type: str = Field(min_length=2, max_length=100)
    mineralogy: list[Mineral] = Field(default_factory=list, max_length=20)
    mineralogy_note: str | None = Field(default=None, max_length=1000)
    sulfides_present: Literal["yes", "no", "unknown"] = "unknown"
    chemistry: Chemistry
    arsenic: ArsenicInfo = Field(default_factory=ArsenicInfo)
    data_confidence: Literal["low", "medium", "high", "unknown"] = "unknown"
    data_verified: bool = False
    lab_source: str | None = Field(default=None, max_length=500)
    measurement_date: date | None = None
    concentration_rsd_pct: float | None = Field(default=None, gt=0, le=50)
    mass_rsd_pct: float | None = Field(default=None, gt=0, le=50)
    duration_days: float = Field(default=180, gt=0, le=3650)
    kinetics: Kinetics = Field(default_factory=Kinetics)
    availability: dict[MetalName, Range] = Field(default_factory=dict)
    recovery_efficiency: Range | None = None
    unaccounted_fraction: Range | None = None
    myco: MycoAssumption | None = None
    is_synthetic: bool = False

    @model_validator(mode="after")
    def _consistency(self):
        if self.sulfides_present == "no":
            sulfide_minerals = {
                "pyrite", "pyrrhotite", "chalcopyrite", "chalcocite",
                "covellite", "sphalerite", "galena", "arsenopyrite",
            }
            if sulfide_minerals & set(self.mineralogy):
                raise ValueError("Указаны сульфидные минералы, но отмечено отсутствие сульфидов")
            if (self.chemistry.sulfide_sulfur_pct or 0) > 0:
                raise ValueError("Сера сульфидная > 0, но отмечено отсутствие сульфидов")
        return self


class BackgroundReference(Strict):
    metal: MetalName
    value_mg_kg: float = Field(gt=0)
    source: str
    effective_date: str
    note: str | None = None


class RegulatoryReference(Strict):
    """Норматив, загруженный администратором с указанием источника. Ядро их не придумывает."""

    metal: MetalName
    value_mg_kg: float = Field(gt=0)
    name: str
    source: str
    effective_date: str
