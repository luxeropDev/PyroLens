import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field, field_validator, model_validator

from ..scientific_engine.types import Mineral
from .common import In, Out

SourceType = Literal["laboratory", "literature", "field", "demo", "other"]
Verification = Literal["unverified", "verified", "rejected"]
Confidence = Literal["low", "medium", "high", "unknown"]
CHEM_FIELDS = ("ph", "fe_mg_kg", "cu_mg_kg", "zn_mg_kg", "pb_mg_kg", "cd_mg_kg", "as_mg_kg")
METAL_COLUMNS = {"Fe": "fe_mg_kg", "Cu": "cu_mg_kg", "Zn": "zn_mg_kg", "Pb": "pb_mg_kg",
                 "Cd": "cd_mg_kg", "As": "as_mg_kg"}
# Приблизительная рамка Казахстана.
LAT_RANGE, LON_RANGE = (40.0, 56.0), (46.0, 88.0)

Conc = Field(default=None, ge=0, le=1_000_000)


class AnalysisIn(In):
    measured_at: date
    source_name: str = Field(min_length=2, max_length=200)
    source_type: SourceType = "laboratory"
    source_reference: str | None = Field(default=None, max_length=500)
    ph: float | None = Field(default=None, ge=0, le=14)
    fe_mg_kg: float | None = Conc
    cu_mg_kg: float | None = Conc
    zn_mg_kg: float | None = Conc
    pb_mg_kg: float | None = Conc
    cd_mg_kg: float | None = Conc
    as_mg_kg: float | None = Conc
    sulfide_sulfur_pct: float | None = Field(default=None, ge=0, le=100)
    moisture_pct: float | None = Field(default=None, ge=0, lt=100)
    as_speciation: str | None = Field(default=None, max_length=500)
    as_labile_fraction: float | None = Field(default=None, ge=0, le=1)
    concentration_rsd_pct: float | None = Field(default=None, gt=0, le=50)
    data_confidence: Confidence = "unknown"
    verification_status: Verification = "unverified"
    is_synthetic: bool = False
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("measured_at")
    @classmethod
    def _not_future(cls, v: date) -> date:
        if v > date.today():
            raise ValueError("Дата измерения не может быть в будущем")
        return v

    @model_validator(mode="after")
    def _check(self):
        if all(getattr(self, f) is None for f in CHEM_FIELDS):
            raise ValueError("Укажите хотя бы один химический показатель (pH или концентрацию)")
        if sum(getattr(self, f) or 0 for f in METAL_COLUMNS.values()) > 1_000_000:
            raise ValueError("Сумма концентраций превышает 1 000 000 mg/kg")
        if self.source_type == "demo":
            self.is_synthetic = True
        return self


class SiteBase(In):
    name: str = Field(min_length=2, max_length=200)
    region: str = Field(min_length=2, max_length=100)
    city: str | None = Field(default=None, max_length=100)
    latitude: float | None = Field(default=None, ge=LAT_RANGE[0], le=LAT_RANGE[1])
    longitude: float | None = Field(default=None, ge=LON_RANGE[0], le=LON_RANGE[1])
    coordinate_source: str | None = Field(default=None, max_length=300)
    waste_type: str = Field(min_length=2, max_length=100)
    mass_t: float = Field(gt=0, le=1e12)
    description: str | None = Field(default=None, max_length=4000)
    mineralogy: list[Mineral] = Field(default_factory=list, max_length=20)
    sulfides_present: Literal["yes", "no", "unknown"] = "unknown"
    is_synthetic: bool = False
    is_published: bool = False

    @model_validator(mode="after")
    def _coordinates(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Укажите обе координаты или ни одной")
        if self.latitude is not None and not self.coordinate_source:
            if not self.is_synthetic:
                raise ValueError("Для координат реального объекта укажите подтверждающий источник")
            self.coordinate_source = "SYNTHETIC: условные координаты"
        return self


class SiteCreate(SiteBase):
    analysis: AnalysisIn | None = None


class SiteUpdate(SiteBase):
    pass


class AnalysisOut(Out):
    id: uuid.UUID
    site_id: uuid.UUID
    measured_at: date
    source_name: str
    source_type: str
    source_reference: str | None
    ph: float | None
    fe_mg_kg: float | None
    cu_mg_kg: float | None
    zn_mg_kg: float | None
    pb_mg_kg: float | None
    cd_mg_kg: float | None
    as_mg_kg: float | None
    sulfide_sulfur_pct: float | None
    moisture_pct: float | None
    as_speciation: str | None
    as_labile_fraction: float | None
    concentration_rsd_pct: float | None
    data_confidence: str
    verification_status: str
    is_synthetic: bool
    notes: str | None
    total_metals_mg_kg: float | None
    metals_measured: int
    created_at: datetime


class SiteOut(Out):
    id: uuid.UUID
    name: str
    region: str
    city: str | None
    latitude: float | None
    longitude: float | None
    coordinate_source: str | None
    waste_type: str
    mass_t: float
    description: str | None
    mineralogy: list[str]
    sulfides_present: str
    is_synthetic: bool
    is_published: bool
    created_by: uuid.UUID | None
    author: str | None
    created_at: datetime
    updated_at: datetime
    latest_analysis: AnalysisOut | None
    analyses_count: int
    risk_category: str
    risk_label: str
    can_edit: bool


class SiteList(Out):
    items: list[SiteOut]
    total: int
    regions: list[str]
    waste_types: list[str]
