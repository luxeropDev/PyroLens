import uuid
from datetime import date, datetime

from sqlalchemy import (
    JSON, Boolean, CheckConstraint, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .base import Entity

ROLES = ("ADMIN", "ANALYST", "VIEWER")


def fk(target: str, ondelete: str, nullable: bool = False):
    return mapped_column(ForeignKey(target, ondelete=ondelete), nullable=nullable, index=True)


class User(Entity):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(254), unique=True)
    username: Mapped[str] = mapped_column(String(32), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16), default="VIEWER")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    token_version: Mapped[int] = mapped_column(Integer, default=0)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (CheckConstraint("role IN ('ADMIN','ANALYST','VIEWER')", name="role"),)


class RefreshToken(Entity):
    __tablename__ = "refresh_tokens"
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    family_id: Mapped[uuid.UUID] = mapped_column(index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(255))


class PasswordResetToken(Entity):
    __tablename__ = "password_reset_tokens"
    user_id: Mapped[uuid.UUID] = fk("users.id", "CASCADE")
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class LoginAttempt(Entity):
    __tablename__ = "login_attempts"
    key: Mapped[str] = mapped_column(String(300))
    __table_args__ = (Index("ix_login_attempts_key_created", "key", "created_at"),)


class DataSource(Entity):
    __tablename__ = "data_sources"
    name: Mapped[str] = mapped_column(String(200), unique=True)
    source_type: Mapped[str] = mapped_column(String(20))
    reference: Mapped[str | None] = mapped_column(String(500))
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    __table_args__ = (
        CheckConstraint("source_type IN ('laboratory','literature','field','demo','other')", name="type"),
    )


class TailingsSite(Entity):
    __tablename__ = "tailings_sites"
    name: Mapped[str] = mapped_column(String(200), index=True)
    region: Mapped[str] = mapped_column(String(100), index=True)
    city: Mapped[str | None] = mapped_column(String(100))
    latitude: Mapped[float | None] = mapped_column(Float)
    longitude: Mapped[float | None] = mapped_column(Float)
    coordinate_source: Mapped[str | None] = mapped_column(String(300))
    waste_type: Mapped[str] = mapped_column(String(100), index=True)
    mass_t: Mapped[float] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)
    mineralogy: Mapped[list] = mapped_column(JSON, default=list)
    sulfides_present: Mapped[str] = mapped_column(String(10), default="unknown")
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False)
    created_by: Mapped[uuid.UUID | None] = fk("users.id", "SET NULL", nullable=True)

    analyses: Mapped[list["ChemicalAnalysis"]] = relationship(
        back_populates="site", cascade="all, delete-orphan", passive_deletes=True,
        order_by="ChemicalAnalysis.measured_at.desc(), ChemicalAnalysis.created_at.desc()",
    )
    simulations: Mapped[list["Simulation"]] = relationship(
        back_populates="site", cascade="all, delete-orphan", passive_deletes=True
    )
    author: Mapped["User | None"] = relationship()

    __table_args__ = (
        CheckConstraint("mass_t > 0", name="mass_positive"),
        CheckConstraint("latitude IS NULL OR (latitude BETWEEN -90 AND 90)", name="latitude"),
        CheckConstraint("longitude IS NULL OR (longitude BETWEEN -180 AND 180)", name="longitude"),
        CheckConstraint("sulfides_present IN ('yes','no','unknown')", name="sulfides"),
    )


def _non_negative(column: str, upper: float) -> CheckConstraint:
    return CheckConstraint(f'{column} IS NULL OR ({column} >= 0 AND {column} <= {upper})', name=f"{column}_range")


class ChemicalAnalysis(Entity):
    __tablename__ = "chemical_analyses"
    site_id: Mapped[uuid.UUID] = fk("tailings_sites.id", "CASCADE")
    data_source_id: Mapped[uuid.UUID] = fk("data_sources.id", "RESTRICT")
    measured_at: Mapped[date] = mapped_column(Date, index=True)
    ph: Mapped[float | None] = mapped_column(Float)
    fe_mg_kg: Mapped[float | None] = mapped_column(Float)
    cu_mg_kg: Mapped[float | None] = mapped_column(Float)
    zn_mg_kg: Mapped[float | None] = mapped_column(Float)
    pb_mg_kg: Mapped[float | None] = mapped_column(Float)
    cd_mg_kg: Mapped[float | None] = mapped_column(Float)
    as_mg_kg: Mapped[float | None] = mapped_column(Float)
    sulfide_sulfur_pct: Mapped[float | None] = mapped_column(Float)
    moisture_pct: Mapped[float | None] = mapped_column(Float)
    as_speciation: Mapped[str | None] = mapped_column(String(500))
    as_labile_fraction: Mapped[float | None] = mapped_column(Float)
    concentration_rsd_pct: Mapped[float | None] = mapped_column(Float)
    data_confidence: Mapped[str] = mapped_column(String(10), default="unknown")
    verification_status: Mapped[str] = mapped_column(String(12), default="unverified", index=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = fk("users.id", "SET NULL", nullable=True)

    site: Mapped[TailingsSite] = relationship(back_populates="analyses")
    data_source: Mapped[DataSource] = relationship(lazy="joined")

    __table_args__ = (
        CheckConstraint("ph IS NULL OR (ph >= 0 AND ph <= 14)", name="ph_range"),
        _non_negative("fe_mg_kg", 1000000), _non_negative("cu_mg_kg", 1000000),
        _non_negative("zn_mg_kg", 1000000), _non_negative("pb_mg_kg", 1000000),
        _non_negative("cd_mg_kg", 1000000), _non_negative("as_mg_kg", 1000000),
        _non_negative("sulfide_sulfur_pct", 100), _non_negative("moisture_pct", 100),
        _non_negative("as_labile_fraction", 1),
        CheckConstraint("verification_status IN ('unverified','verified','rejected')", name="verification"),
        CheckConstraint("data_confidence IN ('low','medium','high','unknown')", name="confidence"),
    )


class Simulation(Entity):
    __tablename__ = "simulations"
    site_id: Mapped[uuid.UUID] = fk("tailings_sites.id", "CASCADE")
    analysis_id: Mapped[uuid.UUID | None] = fk("chemical_analyses.id", "SET NULL", nullable=True)
    author_id: Mapped[uuid.UUID] = fk("users.id", "RESTRICT")
    title: Mapped[str] = mapped_column(String(200))
    model_version: Mapped[str] = mapped_column(String(40))
    input: Mapped[dict] = mapped_column(JSON)
    output: Mapped[dict] = mapped_column(JSON)
    duration_days: Mapped[float] = mapped_column(Float)
    suitability: Mapped[str] = mapped_column(String(24))
    confidence: Mapped[str] = mapped_column(String(12))
    arsenic_risk: Mapped[str] = mapped_column(String(16))
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False)

    site: Mapped[TailingsSite] = relationship(back_populates="simulations")
    author: Mapped[User] = relationship()
    results: Mapped[list["SimulationResult"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )
    __table_args__ = (Index("ix_simulations_created", "created_at"),)


class SimulationResult(Entity):
    """Агрегаты по сценарию (кг, без Fe) для аналитики; полные данные — в Simulation.output."""

    __tablename__ = "simulation_results"
    simulation_id: Mapped[uuid.UUID] = fk("simulations.id", "CASCADE")
    scenario: Mapped[str] = mapped_column(String(20), index=True)
    initial_kg: Mapped[float] = mapped_column(Float)
    residual_low_kg: Mapped[float] = mapped_column(Float)
    residual_high_kg: Mapped[float] = mapped_column(Float)
    mobilized_low_kg: Mapped[float] = mapped_column(Float)
    mobilized_high_kg: Mapped[float] = mapped_column(Float)
    recovered_low_kg: Mapped[float | None] = mapped_column(Float)
    recovered_high_kg: Mapped[float | None] = mapped_column(Float)
    metals: Mapped[dict] = mapped_column(JSON)
    risk_level: Mapped[str] = mapped_column(String(12))
    __table_args__ = (
        CheckConstraint("initial_kg >= 0 AND residual_low_kg >= 0 AND mobilized_low_kg >= 0", name="non_negative"),
    )


class ScientificParameter(Entity):
    """Референсы, вносимые администратором: нормативы и калибровки — только с источником."""

    __tablename__ = "scientific_parameters"
    category: Mapped[str] = mapped_column(String(24), index=True)
    name: Mapped[str] = mapped_column(String(200))
    metal: Mapped[str | None] = mapped_column(String(2))
    value: Mapped[float | None] = mapped_column(Float)
    payload: Mapped[dict | None] = mapped_column(JSON)
    unit: Mapped[str] = mapped_column(String(20))
    source: Mapped[str] = mapped_column(String(500))
    effective_date: Mapped[date] = mapped_column(Date)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_by: Mapped[uuid.UUID | None] = fk("users.id", "SET NULL", nullable=True)
    __table_args__ = (
        CheckConstraint("category IN ('regulatory_reference','kinetic_calibration')", name="category"),
        CheckConstraint("value IS NULL OR value > 0", name="value_positive"),
    )


class ResearchReport(Entity):
    __tablename__ = "research_reports"
    number: Mapped[str] = mapped_column(String(40), unique=True)
    title: Mapped[str] = mapped_column(String(250))
    site_id: Mapped[uuid.UUID | None] = fk("tailings_sites.id", "SET NULL", nullable=True)
    simulation_id: Mapped[uuid.UUID | None] = fk("simulations.id", "SET NULL", nullable=True)
    author_id: Mapped[uuid.UUID] = fk("users.id", "RESTRICT")
    model_version: Mapped[str] = mapped_column(String(40))
    snapshot: Mapped[dict] = mapped_column(JSON)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    is_published: Mapped[bool] = mapped_column(Boolean, default=False)
    author: Mapped[User] = relationship()


class AuditLog(Entity):
    __tablename__ = "audit_logs"
    user_id: Mapped[uuid.UUID | None] = fk("users.id", "SET NULL", nullable=True)
    action: Mapped[str] = mapped_column(String(60), index=True)
    entity_type: Mapped[str | None] = mapped_column(String(40))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    details: Mapped[dict | None] = mapped_column(JSON)
    ip: Mapped[str | None] = mapped_column(String(64))
    user: Mapped["User | None"] = relationship()
    __table_args__ = (Index("ix_audit_logs_created", "created_at"),)
