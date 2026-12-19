from __future__ import annotations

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
from app.models import Base
from app.services.r2 import R2Service


class FakeS3:
    def generate_presigned_url(
        self, *, ClientMethod: str, Params: dict[str, Any], ExpiresIn: int
    ) -> str:
        _ = (ClientMethod, ExpiresIn)
        return f"https://signed.example/{Params['Key']}"

    def delete_objects(self, *, Bucket: str, Delete: dict[str, Any]) -> dict[str, Any]:
        _ = Bucket
        return {"Deleted": Delete["Objects"]}


@pytest.fixture()
def sb_client(tmp_path: Path):
    db_url = f"sqlite:///{tmp_path / 'sb_test.db'}"
    engine = create_db_engine(db_url)
    Base.metadata.create_all(bind=engine)
    SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    settings = Settings(
        app_env="local",
        database_url=db_url,
        r2_bucket_name="storybook-storage",
        r2_endpoint_url="https://fake.r2.cloudflarestorage.com",
        r2_public_base_url="https://pub-fake.r2.dev",
        r2_key_prefix="local",
        r2_access_key_id="k",
        r2_secret_access_key="s",
    )
    r2 = R2Service(settings=settings, client=FakeS3())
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
            db, email="author@example.com", password="Password123!", display_name="Autor"
        )

    try:
        with TestClient(app) as client:
            yield client
    finally:
        engine.dispose()


def _upload_mock_photo(
    client: TestClient,
    name: str,
    *,
    taken_at: str | None = None,
    lat: float | None = None,
    lng: float | None = None,
) -> str:
    presign = client.post(
        "/api/media/presign",
        json={
            "original_filename": name,
            "thumb_bytes": 10_000,
            "display_bytes": 40_000,
            "width": 1600,
            "height": 1200,
            "taken_at": taken_at,
            "gps_lat": lat,
            "gps_lng": lng,
        },
    )
    assert presign.status_code == 201
    asset_id = presign.json()["asset_id"]
    assert client.post(f"/api/media/{asset_id}/confirm").status_code == 200
    return asset_id


def test_storybook_draft_publish_snapshot_auto_journey_share_and_usage(
    sb_client: TestClient,
) -> None:
    assert (
        sb_client.post(
            "/api/auth/login",
            json={"email": "author@example.com", "password": "Password123!"},
        ).status_code
        == 200
    )

    photo_tokyo = _upload_mock_photo(
        sb_client, "tokyo.heic", taken_at="2026-08-10T09:00:00Z", lat=35.6762, lng=139.6503
    )
    photo_kyoto = _upload_mock_photo(
        sb_client, "kyoto.jpg", taken_at="2026-08-12T15:00:00Z", lat=35.0116, lng=135.7681
    )
    photo_home_no_map = _upload_mock_photo(
        sb_client, "casa.jpg", taken_at="2026-08-01T08:00:00Z", lat=40.4168, lng=-3.7038
    )

    # Crear storybook
    sb = sb_client.post("/api/storybooks", json={"title": "Viaje a Japón"}).json()
    sb_id = sb["id"]
    assert sb["publish_status"] == "draft"

    # Crear enlace compartido antes de publicar -> /api/share/{token} devuelve 404
    share = sb_client.post(f"/api/storybooks/{sb_id}/shares").json()
    token = share["token"]
    assert sb_client.get(f"/api/share/{token}").status_code == 404

    # Añadir módulo de tipo inválido -> 422
    bad_mod = sb_client.post(
        f"/api/storybooks/{sb_id}/modules",
        json={"type": "desconocido", "content": {}},
    )
    assert bad_mod.status_code == 422

    # Añadir módulos válidos (texto, foto con pin, galería)
    m_text = sb_client.post(
        f"/api/storybooks/{sb_id}/modules",
        json={"type": "text", "content": {"style": "chapter", "heading": "Día 1", "body": "Hola"}},
    ).json()
    m_photo = sb_client.post(
        f"/api/storybooks/{sb_id}/modules",
        json={
            "type": "photo",
            "content": {
                "media_id": photo_kyoto,
                "caption": "Templo Fushimi Inari",
                "layout": "full",
                "pins": [
                    {"id": "p1", "x_pct": 42.5, "y_pct": 60.0, "title": "Torii", "text": "Rojo"}
                ],
            },
        },
    ).json()
    m_gallery = sb_client.post(
        f"/api/storybooks/{sb_id}/modules",
        json={
            "type": "gallery",
            "content": {
                "layout": "grid",
                "items": [
                    {"id": "g1", "media_id": photo_tokyo, "caption": "Shibuya", "pins": []},
                    {"id": "g2", "media_id": photo_home_no_map, "caption": "Maletas", "pins": []},
                ],
            },
        },
    ).json()

    # Reordenar módulos
    reordered = sb_client.put(
        f"/api/storybooks/{sb_id}/modules/reorder",
        json={"module_ids": [m_text["id"], m_gallery["id"], m_photo["id"]]},
    )
    assert reordered.status_code == 200
    assert [m["id"] for m in reordered.json()] == [m_text["id"], m_gallery["id"], m_photo["id"]]

    # Auto-journey orden cronológico
    journey = sb_client.post(
        f"/api/storybooks/{sb_id}/auto-journey", json={"order_by": "taken_at"}
    ).json()
    assert len(journey["pins"]) == 3
    assert journey["pins"][0]["media_id"] == photo_home_no_map
    assert journey["pins"][1]["media_id"] == photo_tokyo
    assert journey["pins"][2]["media_id"] == photo_kyoto
    assert journey["pins"][2]["target_module_id"] == m_photo["id"]

    # Añadir mapa SOLO con Tokio y Kioto (excluyendo foto de casa para verificar privacidad GPS)
    only_japan_pins = [p for p in journey["pins"] if p["media_id"] != photo_home_no_map]
    m_map = sb_client.post(
        f"/api/storybooks/{sb_id}/modules",
        json={
            "type": "map",
            "content": {
                "title": "Ruta en Japón",
                "style": "dark",
                "mode": "auto_journey",
                "show_route": True,
                "pins": only_japan_pins,
            },
        },
    )
    assert m_map.status_code == 201

    # Publicar versión 1
    published = sb_client.post(f"/api/storybooks/{sb_id}/publish")
    assert published.status_code == 200
    assert published.json()["publish_status"] == "published"

    # Editar borrador después de publicar -> el enlace público NO debe cambiar todavía
    sb_client.patch(f"/api/storybooks/{sb_id}", json={"title": "Título editado en borrador"})
    detail_after_edit = sb_client.get(f"/api/storybooks/{sb_id}").json()
    assert detail_after_edit["publish_status"] == "unpublished_changes"

    # Consultar enlace público sin sesión
    sb_client.post("/api/auth/logout")
    pub_resp = sb_client.get(f"/api/share/{token}")
    assert pub_resp.status_code == 200
    assert pub_resp.headers.get("x-robots-tag") == "noindex, nofollow"
    pub_data = pub_resp.json()
    assert pub_data["title"] == "Viaje a Japón"  # sigue congelado!
    # Privacidad GPS: media_map NO incluye gps_lat/gps_lng
    assert "gps_lat" not in pub_data["media_map"][photo_home_no_map]
    assert "gps_lng" not in pub_data["media_map"][photo_home_no_map]

    # Volver a iniciar sesión: media_usage detecta uso en borrador y publicado
    sb_client.post(
        "/api/auth/login",
        json={"email": "author@example.com", "password": "Password123!"},
    )
    usage = sb_client.get(f"/api/media/{photo_kyoto}/usage").json()
    assert usage["in_use"] is True
    assert usage["references"][0]["in_draft"] is True
    assert usage["references"][0]["in_published"] is True

    # Volver a publicar actualiza el enlace público
    sb_client.post(f"/api/storybooks/{sb_id}/publish")
    assert sb_client.get(f"/api/share/{token}").json()["title"] == "Título editado en borrador"

    # Revocar enlace -> 404 inmediato
    sb_client.delete(f"/api/storybooks/{sb_id}/shares/{share['id']}")
    assert sb_client.get(f"/api/share/{token}").status_code == 404
