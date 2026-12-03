"""CLI: python -m app.cli bootstrap-admin | seed-demo | reset-code <email>"""

import argparse
import getpass
import os
import sys

from sqlalchemy import select

from .core.database import get_sessionmaker
from .core.errors import ApiError
from .models import User
from .schemas.auth import RegisterIn
from .seed.demo import seed_demo
from .services import audit, auth


def bootstrap_admin(if_configured: bool) -> int:
    email, username, password = (os.environ.get(k) for k in ("ADMIN_EMAIL", "ADMIN_USERNAME", "ADMIN_PASSWORD"))
    with get_sessionmaker()() as db:
        if db.scalar(select(User.id).where(User.role == "ADMIN", User.is_active.is_(True))):
            print("Администратор уже существует — пропуск.")
            return 0
        if not (email and username and password):
            if if_configured:
                print("ADMIN_* не заданы. Создайте администратора: python -m app.cli bootstrap-admin")
                return 0
            if not sys.stdin.isatty():
                print("Задайте ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD или запустите интерактивно.", file=sys.stderr)
                return 1
            email = email or input("Email: ").strip()
            username = username or input("Username: ").strip()
            password = getpass.getpass("Password: ")
            if password != getpass.getpass("Повторите пароль: "):
                print("Пароли не совпадают", file=sys.stderr)
                return 1
        try:
            data = RegisterIn(email=email, username=username, password=password, password_confirm=password)
            user = auth.create_user(db, data.email, data.username, data.password, role="ADMIN")
        except (ValueError, ApiError) as exc:
            # Пароль не должен попадать в вывод.
            message = exc.message if isinstance(exc, ApiError) else "; ".join(
                e["msg"] for e in getattr(exc, "errors", lambda: [{"msg": str(exc)}])())
            print(f"Не удалось создать администратора: {message}", file=sys.stderr)
            return 1
        audit.record(db, user, "admin.bootstrap", "user", user.id)
        db.commit()
        print(f"Администратор {user.email} создан.")
    return 0


def reset_code(email: str) -> int:
    with get_sessionmaker()() as db:
        user = db.scalars(select(User).where(User.email == email.lower())).first()
        if user is None:
            print("Пользователь не найден", file=sys.stderr)
            return 1
        code, minutes = auth.create_reset_code(db, None, user)
        print(f"Код восстановления (действует {minutes} мин): {code}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="mycomine")
    sub = parser.add_subparsers(dest="command", required=True)
    admin = sub.add_parser("bootstrap-admin", help="создать первого администратора")
    admin.add_argument("--if-configured", action="store_true", help="не ждать ввода, если ADMIN_* не заданы")
    sub.add_parser("seed-demo", help="загрузить синтетические демонстрационные данные")
    reset = sub.add_parser("reset-code", help="выдать код восстановления пароля")
    reset.add_argument("email")
    args = parser.parse_args()
    if args.command == "bootstrap-admin":
        return bootstrap_admin(args.if_configured)
    if args.command == "reset-code":
        return reset_code(args.email)
    with get_sessionmaker()() as db:
        print(seed_demo(db))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
