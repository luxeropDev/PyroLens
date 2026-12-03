from sqlalchemy import select

from app.models import RefreshToken, User

from .conftest import PASSWORD

REG = {"email": "New.User@Example.com", "username": "newuser", "password": PASSWORD, "password_confirm": PASSWORD}


def test_register_stores_argon2id_hash_and_viewer_role(client, db):
    response = client.post("/api/auth/register", json=REG)
    assert response.status_code == 201, response.text
    assert response.json()["user"]["role"] == "VIEWER"
    assert "password" not in response.text.replace("password_confirm", "")
    user = db.scalars(select(User)).one()
    assert user.email == "new.user@example.com"
    assert user.password_hash.startswith("$argon2id$")
    assert PASSWORD not in user.password_hash
    cookie = response.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api/auth" in cookie


def test_register_validation_and_unique_email(client):
    assert client.post("/api/auth/register", json=REG).status_code == 201
    dup = client.post("/api/auth/register", json=REG | {"email": "new.user@example.com", "username": "other"})
    assert dup.status_code == 409 and dup.json()["error"]["code"] == "conflict"
    for bad in ({"password_confirm": "x"}, {"password": "short1", "password_confirm": "short1"},
                {"email": "nope"}, {"role": "ADMIN"}):
        response = client.post("/api/auth/register", json=REG | {"email": "a@example.com", "username": "abc"} | bad)
        assert response.status_code == 422, bad
        assert response.json()["error"]["details"]


def test_login_me_refresh_rotation_and_logout(client):
    client.post("/api/auth/register", json=REG)
    client.cookies.clear()
    assert client.post("/api/auth/login", json={"email": REG["email"], "password": "wrong-pass-1"}).status_code == 401
    login = client.post("/api/auth/login", json={"email": REG["email"], "password": PASSWORD})
    assert login.status_code == 200
    token = login.json()["access_token"]
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()["username"] == "newuser"
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401

    first = client.cookies.get("mm_refresh")
    assert client.post("/api/auth/refresh").status_code == 200
    second = client.cookies.get("mm_refresh")
    assert first != second

    # Повторное использование старого токена отзывает всю цепочку.
    client.cookies.clear()
    client.cookies.set("mm_refresh", first)
    assert client.post("/api/auth/refresh").status_code == 401
    client.cookies.clear()
    client.cookies.set("mm_refresh", second)
    assert client.post("/api/auth/refresh").status_code == 401


def test_logout_revokes_refresh_token(client, db):
    client.post("/api/auth/register", json=REG)
    raw = client.cookies.get("mm_refresh")
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set("mm_refresh", raw)
    assert client.post("/api/auth/refresh").status_code == 401
    assert all(t.revoked_at for t in db.scalars(select(RefreshToken)))


def test_foreign_origin_rejected(client):
    client.post("/api/auth/register", json=REG)
    assert client.post("/api/auth/refresh", headers={"Origin": "https://evil.example"}).status_code == 403


def test_bruteforce_lockout(client):
    client.post("/api/auth/register", json=REG)
    for _ in range(5):
        assert client.post("/api/auth/login", json={"email": REG["email"], "password": "bad-pass-123"}).status_code == 401
    locked = client.post("/api/auth/login", json={"email": REG["email"], "password": PASSWORD})
    assert locked.status_code == 429 and "retry-after" in locked.headers


def test_change_password_invalidates_sessions(client):
    token = client.post("/api/auth/register", json=REG).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    new = "Another-Secret-77"
    body = {"current_password": PASSWORD, "new_password": new, "new_password_confirm": new}
    assert client.post("/api/auth/change-password", json=body | {"current_password": "no"}, headers=headers).status_code == 400
    assert client.post("/api/auth/change-password", json=body, headers=headers).status_code == 204
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"email": REG["email"], "password": new}).status_code == 200


def test_password_reset_code_is_single_use(client, make_user, db):
    admin = make_user("ADMIN")
    make_user("VIEWER")
    target = db.scalars(select(User).where(User.username == "viewer")).one()
    code = client.post(f"/api/admin/users/{target.id}/reset-code", headers=admin).json()["code"]
    new = "Reset-Secret-99"
    body = {"code": code, "new_password": new, "new_password_confirm": new}
    assert client.post("/api/auth/reset-password", json=body).status_code == 204
    assert client.post("/api/auth/reset-password", json=body).status_code == 400
    assert client.post("/api/auth/login", json={"email": target.email, "password": new}).status_code == 200


def test_bootstrap_admin_from_environment(monkeypatch, db, capsys):
    from app.cli import bootstrap_admin

    monkeypatch.setenv("ADMIN_EMAIL", "root@example.com")
    monkeypatch.setenv("ADMIN_USERNAME", "root")
    monkeypatch.setenv("ADMIN_PASSWORD", PASSWORD)
    assert bootstrap_admin(False) == 0
    assert db.scalars(select(User)).one().role == "ADMIN"
    assert bootstrap_admin(False) == 0
    assert PASSWORD not in capsys.readouterr().out
