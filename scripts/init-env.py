#!/usr/bin/env python3
"""Создаёт .env со случайными секретами. Существующий файл не перезаписывается."""

import os
import re
import secrets
import string
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
target = root / ".env"
if target.exists():
    sys.exit(".env уже существует — оставлен без изменений.")

alphabet = string.ascii_letters + string.digits
password = "".join(secrets.choice(alphabet) for _ in range(18)) + "7a"
values = {
    "POSTGRES_PASSWORD": secrets.token_hex(24),
    "SECRET_KEY": secrets.token_hex(32),
    "ADMIN_EMAIL": "admin@mycomine.example",
    "ADMIN_USERNAME": "admin",
    "ADMIN_PASSWORD": password,
}
text = (root / ".env.example").read_text(encoding="utf-8")
for key, value in values.items():
    text = re.sub(rf"^{key}=.*$", f"{key}={value}", text, flags=re.M)
descriptor = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
    handle.write(text)
print("Создан .env. Логин администратора: ADMIN_EMAIL / ADMIN_PASSWORD в этом файле.")
