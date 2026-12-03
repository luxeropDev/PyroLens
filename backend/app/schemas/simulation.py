import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field, model_validator

from ..scientific_engine.types import SimulationInput
from .common import In, Out


class SimulationRunIn(In):
    site_id: uuid.UUID
    analysis_id: uuid.UUID | None = None
    title: str | None = Field(default=None, max_length=200)
    input: SimulationInput


class PublishIn(In):
    is_published: bool


class SimulationSummary(Out):
    id: uuid.UUID
    title: str
    site_id: uuid.UUID
    site_name: str
    region: str
    author: str
    model_version: str
    duration_days: float
    suitability: str
    suitability_label: str
    confidence: str
    confidence_label: str
    arsenic_risk: str
    arsenic_label: str
    is_synthetic: bool
    is_published: bool
    created_at: datetime
    can_edit: bool


class SimulationOut(SimulationSummary):
    analysis_id: uuid.UUID | None
    input: dict
    output: dict


class SimulationList(Out):
    items: list[SimulationSummary]
    total: int


class ReportIn(In):
    simulation_id: uuid.UUID
    title: str | None = Field(default=None, max_length=250)


class ReportOut(Out):
    id: uuid.UUID
    number: str
    title: str
    site_id: uuid.UUID | None
    simulation_id: uuid.UUID | None
    site_name: str
    author: str
    model_version: str
    is_demo: bool
    is_published: bool
    created_at: datetime
    can_edit: bool


class ParameterIn(In):
    category: Literal["regulatory_reference", "kinetic_calibration"]
    name: str = Field(min_length=3, max_length=200)
    metal: Literal["Fe", "Cu", "Zn", "Pb", "Cd", "As"] | None = None
    value: float | None = Field(default=None, gt=0)
    k_low: float | None = Field(default=None, gt=0, le=10)
    k_mid: float | None = Field(default=None, gt=0, le=10)
    k_high: float | None = Field(default=None, gt=0, le=10)
    source: str = Field(min_length=10, max_length=500)
    effective_date: date
    is_active: bool = True

    @model_validator(mode="after")
    def _shape(self):
        if self.category == "regulatory_reference":
            if self.metal is None or self.value is None:
                raise ValueError("Для норматива укажите элемент и значение (mg/kg)")
        else:
            if None in (self.k_low, self.k_mid, self.k_high):
                raise ValueError("Для калибровки укажите k_low, k_mid и k_high (1/сут)")
            if not self.k_low <= self.k_mid <= self.k_high:
                raise ValueError("Требуется k_low ≤ k_mid ≤ k_high")
        return self


class ParameterOut(Out):
    id: uuid.UUID
    category: str
    name: str
    metal: str | None
    value: float | None
    payload: dict | None
    unit: str
    source: str
    effective_date: date
    is_active: bool
