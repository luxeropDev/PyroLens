import uuid
from datetime import timedelta

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from ..core import security
from ..core.config import get_settings
from ..core.errors import ApiError
from ..models import LoginAttempt, PasswordResetToken, RefreshToken, User
from ..schemas.auth import RegisterIn
from . import audit

BAD_CREDENTIALS = "Неверный email или пароль"
SESSION_INVALID = "Сессия недействительна, войдите снова"


def create_user(db: Session, email: str, username: str, password: str, role: str = "VIEWER") -> User:
    email = email.lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise ApiError(409, "Пользователь с таким email уже зарегистрирован",
                       [{"field": "email", "message": "Email уже занят"}])
    if db.scalar(select(User.id).where(func.lower(User.username) == username.lower())):
        raise ApiError(409, "Имя пользователя уже занято",
                       [{"field": "username", "message": "Имя уже занято"}])
    user = User(email=email, username=username, password_hash=security.hash_password(password), role=role)
    db.add(user)
    db.flush()
    return user


def register(db: Session, data: RegisterIn, ip: str | None) -> User:
    if not get_settings().registration_enabled:
        raise ApiError(403, "Самостоятельная регистрация отключена администратором")
    user = create_user(db, data.email, data.username, data.password)
    audit.record(db, user, "auth.register", "user", user.id, ip=ip)
    db.commit()
    return user


def _throttle_keys(email: str, ip: str | None) -> list[tuple[str, int]]:
    settings = get_settings()
    keys = [(f"email:{email}", settings.login_max_attempts)]
    if ip:
        keys.append((f"ip:{ip}", settings.login_max_attempts_per_ip))
    return keys


def ensure_not_throttled(db: Session, keys: list[tuple[str, int]]) -> None:
    window = timedelta(minutes=get_settings().login_window_minutes)
    since = security.utcnow() - window
    for key, limit in keys:
        count = db.scalar(select(func.count()).select_from(LoginAttempt)
                          .where(LoginAttempt.key == key, LoginAttempt.created_at >= since))
        if count >= limit:
            raise ApiError(429, "Слишком много неудачных попыток. Повторите позже.",
                           headers={"Retry-After": str(int(window.total_seconds()))})


def register_failure(db: Session, keys: list[tuple[str, int]]) -> None:
    for key, _ in keys:
        db.add(LoginAttempt(key=key))
    db.execute(delete(LoginAttempt).where(LoginAttempt.created_at < security.utcnow() - timedelta(days=1)))


def authenticate(db: Session, email: str, password: str, ip: str | None) -> User:
    email = email.lower()
    keys = _throttle_keys(email, ip)
    ensure_not_throttled(db, keys)
    user = db.scalars(select(User).where(User.email == email)).first()
    valid = security.verify_password(password, user.password_hash if user else None)
    if not valid or user is None or not user.is_active:
        register_failure(db, keys)
        audit.record(db, user, "auth.login_failed", "user", user.id if user else None, ip=ip)
        db.commit()
        raise ApiError(401, BAD_CREDENTIALS)
    if security.needs_rehash(user.password_hash):
        user.password_hash = security.hash_password(password)
    user.last_login_at = security.utcnow()
    db.execute(delete(LoginAttempt).where(LoginAttempt.key == f"email:{email}"))
    audit.record(db, user, "auth.login", "user", user.id, ip=ip)
    return user


def issue_refresh(db: Session, user: User, user_agent: str | None, family: uuid.UUID | None = None) -> str:
    raw = security.new_opaque_token()
    db.add(RefreshToken(
        user_id=user.id, token_hash=security.token_digest(raw), family_id=family or uuid.uuid4(),
        expires_at=security.utcnow() + timedelta(days=get_settings().refresh_token_days),
        user_agent=(user_agent or "")[:255] or None,
    ))
    return raw


def rotate_refresh(db: Session, raw: str | None, user_agent: str | None, ip: str | None) -> tuple[User, str]:
    if not raw:
        raise ApiError(401, SESSION_INVALID)
    token = db.scalars(select(RefreshToken).where(RefreshToken.token_hash == security.token_digest(raw))
                       .with_for_update()).first()
    if token is None:
        raise ApiError(401, SESSION_INVALID)
    user = db.get(User, token.user_id)
    if token.revoked_at is not None:
        # Повторное предъявление отозванного токена: вероятная кража — отзываем всю цепочку.
        revoke_family(db, token.family_id)
        audit.record(db, user, "auth.refresh_reuse", "user", token.user_id, ip=ip)
        db.commit()
        raise ApiError(401, SESSION_INVALID)
    if security.aware(token.expires_at) <= security.utcnow() or user is None or not user.is_active:
        raise ApiError(401, SESSION_INVALID)
    token.revoked_at = security.utcnow()
    new_raw = issue_refresh(db, user, user_agent, token.family_id)
    db.commit()
    return user, new_raw


def revoke_family(db: Session, family: uuid.UUID) -> None:
    db.execute(update(RefreshToken).where(RefreshToken.family_id == family, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=security.utcnow()))


def revoke_all(db: Session, user: User) -> None:
    user.token_version += 1
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=security.utcnow()))


def logout(db: Session, raw: str | None, ip: str | None) -> None:
    if not raw:
        return
    token = db.scalars(select(RefreshToken).where(RefreshToken.token_hash == security.token_digest(raw))).first()
    if token:
        revoke_family(db, token.family_id)
        audit.record(db, db.get(User, token.user_id), "auth.logout", "user", token.user_id, ip=ip)
        db.commit()


def change_password(db: Session, user: User, current: str, new: str, ip: str | None) -> None:
    keys = [(f"pwchange:{user.id}", get_settings().login_max_attempts)]
    ensure_not_throttled(db, keys)
    if not security.verify_password(current, user.password_hash):
        register_failure(db, keys)
        db.commit()
        raise ApiError(400, "Текущий пароль указан неверно")
    user.password_hash = security.hash_password(new)
    revoke_all(db, user)
    audit.record(db, user, "auth.password_changed", "user", user.id, ip=ip)
    db.commit()


def create_reset_code(db: Session, admin: User | None, user: User) -> tuple[str, int]:
    minutes = get_settings().reset_code_minutes
    db.execute(update(PasswordResetToken)
               .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
               .values(used_at=security.utcnow()))
    raw = security.new_opaque_token()
    db.add(PasswordResetToken(user_id=user.id, token_hash=security.token_digest(raw),
                              expires_at=security.utcnow() + timedelta(minutes=minutes)))
    audit.record(db, admin, "auth.reset_code_issued", "user", user.id)
    db.commit()
    return raw, minutes


def reset_password(db: Session, code: str, new: str, ip: str | None) -> None:
    keys = [(f"reset:{ip or 'unknown'}", get_settings().login_max_attempts_per_ip)]
    ensure_not_throttled(db, keys)
    token = db.scalars(select(PasswordResetToken)
                       .where(PasswordResetToken.token_hash == security.token_digest(code))
                       .with_for_update()).first()
    if token is None or token.used_at is not None or security.aware(token.expires_at) <= security.utcnow():
        register_failure(db, keys)
        db.commit()
        raise ApiError(400, "Код восстановления недействителен или истёк")
    user = db.get(User, token.user_id)
    token.used_at = security.utcnow()
    user.password_hash = security.hash_password(new)
    revoke_all(db, user)
    db.execute(delete(LoginAttempt).where(LoginAttempt.key == f"email:{user.email}"))
    audit.record(db, user, "auth.password_reset", "user", user.id, ip=ip)
    db.commit()
