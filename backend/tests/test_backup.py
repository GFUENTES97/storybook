from __future__ import annotations

import io
import sqlite3
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from cryptography.exceptions import InvalidTag

from app.core.config import Settings
from app.services.sqlite_backup import backup_sqlite_to_r2, restore_sqlite_from_r2


class FakeBackupS3:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, datetime]] = {}

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str) -> None:
        _ = (Bucket, ContentType)
        self.objects[Key] = (Body, datetime.now(UTC))

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        _ = Bucket
        data, _ = self.objects[Key]
        return {"Body": io.BytesIO(data)}

    def list_objects_v2(self, *, Bucket: str, Prefix: str) -> dict[str, Any]:
        _ = Bucket
        return {
            "Contents": [
                {"Key": k, "LastModified": ts}
                for k, (_, ts) in self.objects.items()
                if k.startswith(Prefix)
            ]
        }

    def delete_objects(self, *, Bucket: str, Delete: dict[str, Any]) -> None:
        _ = Bucket
        for obj in Delete["Objects"]:
            self.objects.pop(obj["Key"], None)


def test_encrypted_sqlite_backup_restore_and_retention(tmp_path: Path) -> None:
    src_db = tmp_path / "live.db"
    with sqlite3.connect(src_db) as conn:
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);")
        conn.execute("INSERT INTO notes (body) VALUES ('Recuerdo de Kioto');")
        conn.commit()

    settings = Settings(
        app_env="prod",
        r2_key_prefix="prod",
        database_url=f"sqlite:///{src_db}",
        r2_backup_bucket_name="storybook-storage",
        backup_encryption_key="clave-super-secreta-para-backups-2026",
    )
    fake_s3 = FakeBackupS3()
    old_key = "prod/sqlite-backups/storybook-20250101T000000Z-old.db.gz.enc"
    fake_s3.objects[old_key] = (b"old", datetime.now(UTC) - timedelta(days=45))

    result = backup_sqlite_to_r2(settings=settings, s3_client=fake_s3, retention_days=30)
    assert result["bucket"] == "storybook-storage"
    assert result["pruned_old_backups"] == 1
    assert old_key not in fake_s3.objects
    # Sufijo aleatorio de 128 bits (32 hex) para defensa en profundidad en bucket compartido
    suffix = result["key"].removesuffix(".db.gz.enc").rsplit("-", 1)[-1]
    assert len(suffix) == 32

    # Restauración correcta
    restored_db = tmp_path / "restored.db"
    restore_sqlite_from_r2(
        settings=settings,
        s3_client=fake_s3,
        object_key=result["key"],
        target_path=restored_db,
    )
    with sqlite3.connect(restored_db) as conn:
        rows = conn.execute("SELECT body FROM notes;").fetchall()
    assert rows == [("Recuerdo de Kioto",)]

    # Clave incorrecta falla autenticación GCM
    wrong_settings = Settings(
        app_env="prod",
        r2_key_prefix="prod",
        database_url=f"sqlite:///{src_db}",
        r2_backup_bucket_name="storybook-storage",
        backup_encryption_key="otra-clave-distinta-muy-larga-999",
    )
    with pytest.raises(InvalidTag):
        restore_sqlite_from_r2(
            settings=wrong_settings,
            s3_client=fake_s3,
            object_key=result["key"],
            target_path=tmp_path / "bad.db",
        )
