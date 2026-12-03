from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def _default_demo_dir() -> str:
    backend = Path(__file__).resolve().parents[2]
    for root in (backend, backend.parent):
        if (root / "data" / "demo").is_dir():
            return str(root / "data" / "demo")
    return str(backend / "data" / "demo")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    environment: Literal["development", "production", "test"] = "development"
    database_url: str
    secret_key: str = Field(min_length=32)
    access_token_minutes: int = 15
    refresh_token_days: int = 14
    reset_code_minutes: int = 60
    cors_origins: str = "http://localhost:3100,http://127.0.0.1:3100"
    cookie_secure: bool | None = None
    cookie_samesite: Literal["strict", "lax"] = "strict"
    registration_enabled: bool = True
    login_max_attempts: int = 5
    login_max_attempts_per_ip: int = 30
    login_window_minutes: int = 15
    trust_proxy: bool = False
    demo_data_dir: str = Field(default_factory=_default_demo_dir)

    @field_validator("secret_key")
    @classmethod
    def _not_placeholder(cls, value: str) -> str:
        if value.lower().startswith("change"):
            raise ValueError("SECRET_KEY содержит значение-заглушку")
        return value

    @property
    def origins(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip() and o.strip() != "*"]

    @property
    def secure_cookies(self) -> bool:
        return self.environment == "production" if self.cookie_secure is None else self.cookie_secure


@lru_cache
def get_settings() -> Settings:
    return Settings()
