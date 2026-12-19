from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings, get_settings
from app.core.database import create_db_engine, get_db
from app.main import create_app


def test_health_endpoint_with_sqlite_wal(tmp_path: Path) -> None:
    db_file = tmp_path / "test_storybook.db"
    db_url = f"sqlite:///{db_file}"
    test_engine = create_db_engine(db_url)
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

    try:
        with TestClient(app) as client:
            response = client.get("/api/health")
        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "ok"
        assert body["db"] == "ok"
        assert body["journal_mode"] == "wal"
        assert body["foreign_keys"] is True
        assert body["env"] == "local"
    finally:
        test_engine.dispose()
