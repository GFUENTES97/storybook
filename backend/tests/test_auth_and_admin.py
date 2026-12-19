from __future__ import annotations

from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.cli import create_or_update_admin
from app.core.config import Settings, get_settings
from app.core.database import create_db_engine, get_db
from app.main import create_app
from app.models import Base, Invitation, UserSession
from app.models.auth import utcnow


@pytest.fixture()
def auth_client(tmp_path: Path):
    db_file = tmp_path / "auth_test.db"
    db_url = f"sqlite:///{db_file}"
    test_engine = create_db_engine(db_url)
    Base.metadata.create_all(bind=test_engine)
    TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False)

    settings = Settings(
        app_env="local",
        database_url=db_url,
        r2_endpoint_url="",
        r2_public_base_url="",
        r2_access_key_id="",
        r2_secret_access_key="",
    )
    app = create_app(settings=settings)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = lambda: settings

    with TestingSessionLocal() as db:
        create_or_update_admin(
            db,
            email="admin@example.com",
            password="AdminPassword123!",
            display_name="Raúl Admin",
        )

    try:
        with TestClient(app) as client:
            yield client, TestingSessionLocal
    finally:
        test_engine.dispose()


def test_create_admin_is_idempotent(auth_client) -> None:
    _, session_factory = auth_client
    with session_factory() as db:
        user1, created1 = create_or_update_admin(
            db,
            email="admin@example.com",
            password="AdminPassword123!",
            display_name="Otro Nombre",
        )
        assert created1 is False
        assert user1.display_name == "Raúl Admin"


def test_login_logout_and_csrf_protection(auth_client) -> None:
    client, _ = auth_client

    # Sin sesión -> 401
    assert client.get("/api/auth/me").status_code == 401

    # CSRF con origen malicioso -> 403
    bad_csrf = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert bad_csrf.status_code == 403

    # Login válido
    resp = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
        headers={"Origin": "http://localhost:5173"},
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"
    assert resp.json()["storage_quota_bytes"] == 1_073_741_824

    # /me autenticado
    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["email"] == "admin@example.com"

    # Logout invalida sesión
    assert client.post("/api/auth/logout").status_code == 204
    assert client.get("/api/auth/me").status_code == 401


def test_expired_session_is_rejected(auth_client) -> None:
    client, session_factory = auth_client
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "admin@example.com", "password": "AdminPassword123!"},
        ).status_code
        == 200
    )

    with session_factory() as db:
        session_row = db.query(UserSession).first()
        assert session_row is not None
        session_row.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()

    assert client.get("/api/auth/me").status_code == 401


def test_invite_only_registration_admin_controls_and_password_reset(auth_client) -> None:
    client, session_factory = auth_client

    # Registro sin código válido falla
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "code": "codigo-inventado-123",
            "email": "amigo@example.com",
            "display_name": "Amigo",
            "password": "UserPassword123!",
        },
    )
    assert bad_reg.status_code == 400

    # Admin inicia sesión y crea dos invitaciones
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "admin@example.com", "password": "AdminPassword123!"},
        ).status_code
        == 200
    )

    inv1 = client.post(
        "/api/admin/invitations",
        json={"default_quota_mb": 1024, "expires_in_days": 7, "note": "Mamá"},
    )
    assert inv1.status_code == 201
    code1 = inv1.json()["code"]
    assert inv1.json()["default_quota_bytes"] == 1_073_741_824

    inv2 = client.post(
        "/api/admin/invitations",
        json={"default_quota_mb": 512, "expires_in_days": 7, "note": "Revocada"},
    )
    assert inv2.status_code == 201
    assert client.delete(f"/api/admin/invitations/{inv2.json()['id']}").status_code == 200

    # Comprobación pública de invitaciones
    assert client.get(f"/api/auth/invitations/{code1}").json()["valid"] is True
    assert client.get(f"/api/auth/invitations/{inv2.json()['code']}").json()["valid"] is False

    # Admin cierra sesión y nuevo usuario se registra con code1
    client.post("/api/auth/logout")
    reg = client.post(
        "/api/auth/register",
        json={
            "code": code1,
            "email": "mama@example.com",
            "display_name": "Mamá",
            "password": "MamaPassword123!",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["id"]
    assert reg.json()["role"] == "user"
    assert reg.json()["storage_quota_bytes"] == 1_073_741_824

    # Reutilizar código falla
    reuse = client.post(
        "/api/auth/register",
        json={
            "code": code1,
            "email": "otro@example.com",
            "display_name": "Otro",
            "password": "OtroPassword123!",
        },
    )
    assert reuse.status_code == 400

    # Usuario normal recibe 403 en /api/admin/*
    assert client.get("/api/admin/users").status_code == 403
    assert client.get("/api/admin/invitations").status_code == 403

    # Admin vuelve a entrar, ajusta cuota y genera enlace de reseteo
    client.post("/api/auth/logout")
    client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "AdminPassword123!"},
    )
    new_quota = 2 * 1_073_741_824
    upd = client.patch(f"/api/admin/users/{user_id}", json={"storage_quota_bytes": new_quota})
    assert upd.status_code == 200
    assert upd.json()["storage_quota_bytes"] == new_quota

    # Admin no puede desactivarse a sí mismo
    me_admin = client.get("/api/auth/me").json()
    self_disable = client.patch(
        f"/api/admin/users/{me_admin['id']}", json={"is_active": False}
    )
    assert self_disable.status_code == 400

    reset_link = client.post(f"/api/admin/users/{user_id}/reset-password-link")
    assert reset_link.status_code == 201
    token = reset_link.json()["reset_path"].split("token=")[1]

    # Canjear enlace de reseteo una vez funciona; la segunda vez falla
    client.post("/api/auth/logout")
    do_reset = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "NuevaPassword456!"},
    )
    assert do_reset.status_code == 200

    second_try = client.post(
        "/api/auth/reset-password",
        json={"token": token, "new_password": "OtraPassword789!"},
    )
    assert second_try.status_code == 400

    # Login con nueva contraseña funciona; antigua falla
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "mama@example.com", "password": "MamaPassword123!"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/auth/login",
            json={"email": "mama@example.com", "password": "NuevaPassword456!"},
        ).status_code
        == 200
    )

    # Invitación caducada también se rechaza
    with session_factory() as db:
        db_session: Session = db
        expired_inv = Invitation(
            code="expired-code-999",
            created_by=me_admin["id"],
            default_quota_bytes=1_073_741_824,
            expires_at=utcnow() - timedelta(hours=1),
        )
        db_session.add(expired_inv)
        db_session.commit()

    assert client.get("/api/auth/invitations/expired-code-999").json()["valid"] is False
