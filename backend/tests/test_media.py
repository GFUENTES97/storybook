from __future__ import annotations

from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.api.media import get_r2_service
from app.cli import create_or_update_admin
from app.core.config import Settings, get_settings
from app.core.database import create_db_engine, get_db
from app.main import create_app
from app.models import Base, MediaAsset
from app.models.auth import utcnow
from app.services.media_cleanup import purge_expired_media
from app.services.r2 import R2Service


class FakeS3:
    def __init__(self) -> None:
        self.deleted_keys: list[str] = []

    def generate_presigned_url(
        self, *, ClientMethod: str, Params: dict[str, Any], ExpiresIn: int
    ) -> str:
        _ = (ClientMethod, ExpiresIn)
        return f"https://r2-signed.example/{Params['Key']}"

    def delete_objects(self, *, Bucket: str, Delete: dict[str, Any]) -> dict[str, Any]:
        _ = Bucket
        for obj in Delete["Objects"]:
            self.deleted_keys.append(obj["Key"])
        return {"Deleted": Delete["Objects"]}


@pytest.fixture()
def media_env(tmp_path: Path):
    db_url = f"sqlite:///{tmp_path / 'media_test.db'}"
    engine = create_db_engine(db_url)
    Base.metadata.create_all(bind=engine)
    SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    settings = Settings(
        app_env="pre",
        database_url=db_url,
        r2_bucket_name="storybook-storage",
        r2_endpoint_url="https://fake.r2.cloudflarestorage.com",
        r2_public_base_url="https://pub-fake.r2.dev",
        r2_key_prefix="pre",
        r2_access_key_id="k",
        r2_secret_access_key="s",
    )
    fake_s3 = FakeS3()
    r2 = R2Service(settings=settings, client=fake_s3)
    app = create_app(settings=settings)

    def override_db():
        db = SessionMaker()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_r2_service] = lambda: r2

    with SessionMaker() as db:
        create_or_update_admin(
            db,
            email="u1@example.com",
            password="Password123!",
            display_name="Usuario 1",
            quota_bytes=500_000,  # 500 KB para probar cuota fácilmente
        )
        create_or_update_admin(
            db,
            email="u2@example.com",
            password="Password123!",
            display_name="Usuario 2",
            quota_bytes=500_000,
        )

    try:
        with TestClient(app, base_url="https://testserver") as client:
            yield client, SessionMaker, r2, fake_s3
    finally:
        engine.dispose()


def test_media_presign_confirm_quota_filters_isolation_and_cleanup(media_env) -> None:
    client, session_factory, r2, fake_s3 = media_env

    assert (
        client.post(
            "/api/auth/login",
            json={"email": "u1@example.com", "password": "Password123!"},
        ).status_code
        == 200
    )

    # Subida 1 con GPS y etiquetas (250 KB total)
    p1 = client.post(
        "/api/media/presign",
        json={
            "original_filename": "IMG_001.HEIC",
            "thumb_bytes": 50_000,
            "display_bytes": 200_000,
            "width": 1800,
            "height": 1200,
            "taken_at": "2026-08-12T10:30:00Z",
            "gps_lat": 35.6762,
            "gps_lng": 139.6503,
            "tags": ["Japón 2026", "tokIo", "japón 2026"],
        },
    )
    assert p1.status_code == 201
    asset1_id = p1.json()["asset_id"]
    assert "pre/variants/" in p1.json()["thumb_url"]

    c1 = client.post(f"/api/media/{asset1_id}/confirm")
    assert c1.status_code == 200
    assert c1.json()["tags"] == ["Japón 2026", "tokIo"]
    assert c1.json()["gps_lat"] == pytest.approx(35.6762)

    # Subida 2 sin GPS (200 KB total -> suma 450 KB <= 500 KB)
    p2 = client.post(
        "/api/media/presign",
        json={
            "original_filename": "WA_002.jpg",
            "thumb_bytes": 40_000,
            "display_bytes": 160_000,
            "width": 1600,
            "height": 1200,
            "tags": ["Familia"],
        },
    )
    assert p2.status_code == 201
    asset2_id = p2.json()["asset_id"]
    assert client.post(f"/api/media/{asset2_id}/confirm").status_code == 200

    # Subida 3 excede cuota (100 KB -> 550 KB > 500 KB) -> 413
    p3 = client.post(
        "/api/media/presign",
        json={
            "original_filename": "big.jpg",
            "thumb_bytes": 20_000,
            "display_bytes": 80_000,
            "width": 1600,
            "height": 1200,
        },
    )
    assert p3.status_code == 413

    # Filtros: has_gps y tag
    gps_only = client.get("/api/media?has_gps=true").json()
    assert gps_only["total"] == 1
    assert gps_only["items"][0]["id"] == asset1_id
    assert gps_only["storage_used_bytes"] == 450_000

    no_gps = client.get("/api/media?has_gps=false").json()
    assert no_gps["total"] == 1
    assert no_gps["items"][0]["id"] == asset2_id

    by_tag = client.get("/api/media?tag=familia").json()
    assert by_tag["total"] == 1

    # Editar GPS manualmente en asset2
    upd = client.patch(
        f"/api/media/{asset2_id}",
        json={"gps_lat": 40.4168, "gps_lng": -3.7038, "tags": ["Familia", "Madrid"]},
    )
    assert upd.status_code == 200
    assert upd.json()["gps_lat"] == pytest.approx(40.4168)

    # Aislamiento: usuario 2 no puede ver/editar/borrar fotos de usuario 1
    client.post("/api/auth/logout")
    client.post(
        "/api/auth/login",
        json={"email": "u2@example.com", "password": "Password123!"},
    )
    assert client.get("/api/media").json()["total"] == 0
    assert client.patch(f"/api/media/{asset1_id}", json={"tags": ["hack"]}).status_code == 404
    assert client.delete(f"/api/media/{asset1_id}").status_code == 404

    # Volver a u1 y borrar asset1 (libera cuota)
    client.post("/api/auth/logout")
    client.post(
        "/api/auth/login",
        json={"email": "u1@example.com", "password": "Password123!"},
    )
    assert client.get(f"/api/media/{asset1_id}/usage").json()["in_use"] is False
    assert client.delete(f"/api/media/{asset1_id}").status_code == 204
    assert client.get("/api/media").json()["storage_used_bytes"] == 200_000

    # Purga tras 30 días borra claves en R2
    with session_factory() as db:
        row = db.get(MediaAsset, asset1_id)
        assert row is not None
        row.deleted_at = utcnow() - timedelta(days=31)
        db.commit()
        stats = purge_expired_media(db, r2)
        assert stats["purged_assets"] == 1
        assert stats["deleted_r2_objects"] == 2
        assert len(fake_s3.deleted_keys) == 2
