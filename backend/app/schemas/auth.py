import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from .common import In, Out

Role = Literal["ADMIN", "ANALYST", "VIEWER"]
USERNAME_RE = re.compile(r"^[A-Za-z0-9_.-]{3,32}$")


def check_password_strength(value: str) -> str:
    if len(value) < 10:
        raise ValueError("Пароль должен содержать не менее 10 символов")
    if len(value) > 128:
        raise ValueError("Пароль не может быть длиннее 128 символов")
    if not (re.search(r"[^\W\d_]", value) and re.search(r"\d", value)):
        raise ValueError("Пароль должен содержать буквы и цифры")
    return value


class _NewPassword(BaseModel):
    """Пароли намеренно не обрезаются по пробелам."""

    model_config = {"extra": "forbid"}


class RegisterIn(_NewPassword):
    email: EmailStr
    username: str
    password: str
    password_confirm: str

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        if not USERNAME_RE.match(v):
            raise ValueError("Имя пользователя: 3–32 символа, латиница, цифры, _ . -")
        return v

    @field_validator("password")
    @classmethod
    def _password(cls, v: str) -> str:
        return check_password_strength(v)

    @model_validator(mode="after")
    def _match(self):
        if self.password != self.password_confirm:
            raise ValueError("Пароли не совпадают")
        return self


class LoginIn(_NewPassword):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordIn(_NewPassword):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str
    new_password_confirm: str

    @field_validator("new_password")
    @classmethod
    def _password(cls, v: str) -> str:
        return check_password_strength(v)

    @model_validator(mode="after")
    def _match(self):
        if self.new_password != self.new_password_confirm:
            raise ValueError("Пароли не совпадают")
        return self


class ResetPasswordIn(_NewPassword):
    code: str = Field(min_length=20, max_length=100)
    new_password: str
    new_password_confirm: str

    @field_validator("new_password")
    @classmethod
    def _password(cls, v: str) -> str:
        return check_password_strength(v)

    @model_validator(mode="after")
    def _match(self):
        if self.new_password != self.new_password_confirm:
            raise ValueError("Пароли не совпадают")
        return self


class UserOut(Out):
    id: uuid.UUID
    email: str
    username: str
    role: Role
    is_active: bool
    created_at: datetime
    last_login_at: datetime | None


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class RoleIn(In):
    role: Role


class ActiveIn(In):
    is_active: bool
