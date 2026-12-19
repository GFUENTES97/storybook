"""Backups online cifrados (AES-256-GCM) de SQLite hacia Cloudflare R2."""

from __future__ import annotations

import gzip
import os
import secrets
import shutil
import sqlite3
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from app.core.config import Settings

MAGIC_HEADER = b"SBK1"
SALT_LEN = 16
NONCE_LEN = 12
KDF_ITERATIONS = 310_000


def _derive_key(passphrase: str, salt: bytes) -> bytes:
    cleaned = passphrase.strip()
    if len(cleaned) < 16 or cleaned.startswith("CAMBIAR_"):
        raise ValueError(
            "BACKUP_ENCRYPTION_KEY debe ser una clave secreta real de al menos 16 caracteres."
        )
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=salt,
        iterations=KDF_ITERATIONS,
    )
    return kdf.derive(cleaned.encode("utf-8"))


def encrypt_bytes(plaintext: bytes, passphrase: str) -> bytes:
    salt = os.urandom(SALT_LEN)
    nonce = os.urandom(NONCE_LEN)
    key = _derive_key(passphrase, salt)
    ciphertext = AESGCM(key).encrypt(nonce, plaintext, MAGIC_HEADER)
    return MAGIC_HEADER + salt + nonce + ciphertext


def decrypt_bytes(blob: bytes, passphrase: str) -> bytes:
    min_len = len(MAGIC_HEADER) + SALT_LEN + NONCE_LEN + 16
    if len(blob) < min_len or not blob.startswith(MAGIC_HEADER):
        raise ValueError("Formato de backup cifrado no válido.")
    offset = len(MAGIC_HEADER)
    salt = blob[offset : offset + SALT_LEN]
    offset += SALT_LEN
    nonce = blob[offset : offset + NONCE_LEN]
    offset += NONCE_LEN
    ciphertext = blob[offset:]
    key = _derive_key(passphrase, salt)
    return AESGCM(key).decrypt(nonce, ciphertext, MAGIC_HEADER)


def resolve_sqlite_path(database_url: str) -> Path:
    if not database_url.startswith("sqlite:///"):
        raise ValueError("Solo se soportan backups SQLite para URLs sqlite:///...")
    raw = database_url.removeprefix("sqlite:///")
    if not raw or raw == ":memory:":
        raise ValueError("No se puede respaldar una base de datos en memoria.")
    return Path(raw).expanduser().resolve()


def create_consistent_sqlite_copy(source_path: Path, dest_path: Path) -> None:
    if not source_path.is_file():
        raise FileNotFoundError(f"Base de datos SQLite no encontrada: {source_path}")
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(f"file:{source_path}?mode=ro", uri=True) as src:
        with sqlite3.connect(dest_path) as dst:
            src.backup(dst)


def verify_sqlite_integrity(db_path: Path) -> None:
    with sqlite3.connect(db_path) as conn:
        result = conn.execute("PRAGMA integrity_check;").fetchone()
    if not result or result[0] != "ok":
        raise RuntimeError(f"Fallo de integridad SQLite tras restaurar: {result}")


def backup_sqlite_to_r2(
    *,
    settings: Settings,
    s3_client: Any,
    bucket_name: str | None = None,
    retention_days: int = 30,
) -> dict[str, Any]:
    target_bucket = bucket_name or settings.r2_backup_bucket_name or settings.r2_bucket_name
    source_path = resolve_sqlite_path(settings.database_url)
    prefix = f"{settings.effective_r2_prefix}/sqlite-backups"
    stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%SZ")
    rand_suffix = secrets.token_hex(16)
    object_key = f"{prefix}/storybook-{stamp}-{rand_suffix}.db.gz.enc"

    with tempfile.TemporaryDirectory() as tmp:
        copy_path = Path(tmp) / "snapshot.db"
        create_consistent_sqlite_copy(source_path, copy_path)
        raw_bytes = copy_path.read_bytes()

    compressed = gzip.compress(raw_bytes, compresslevel=6)
    encrypted = encrypt_bytes(compressed, settings.backup_encryption_key)

    s3_client.put_object(
        Bucket=target_bucket,
        Key=object_key,
        Body=encrypted,
        ContentType="application/octet-stream",
    )

    pruned = 0
    if retention_days > 0:
        cutoff = datetime.now(UTC) - timedelta(days=retention_days)
        listing = s3_client.list_objects_v2(Bucket=target_bucket, Prefix=f"{prefix}/")
        expired_keys = [
            obj["Key"]
            for obj in listing.get("Contents", [])
            if obj.get("LastModified") and obj["LastModified"].astimezone(UTC) < cutoff
        ]
        if expired_keys:
            s3_client.delete_objects(
                Bucket=target_bucket,
                Delete={"Objects": [{"Key": k} for k in expired_keys], "Quiet": True},
            )
            pruned = len(expired_keys)

    return {
        "bucket": target_bucket,
        "key": object_key,
        "raw_bytes": len(raw_bytes),
        "encrypted_bytes": len(encrypted),
        "pruned_old_backups": pruned,
    }


def restore_sqlite_from_r2(
    *,
    settings: Settings,
    s3_client: Any,
    object_key: str,
    target_path: Path,
    bucket_name: str | None = None,
) -> Path:
    target_bucket = bucket_name or settings.r2_backup_bucket_name or settings.r2_bucket_name
    resp = s3_client.get_object(Bucket=target_bucket, Key=object_key)
    encrypted = resp["Body"].read()
    compressed = decrypt_bytes(encrypted, settings.backup_encryption_key)
    raw_sqlite = gzip.decompress(compressed)

    target_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        candidate = Path(tmp) / "restored.db"
        candidate.write_bytes(raw_sqlite)
        verify_sqlite_integrity(candidate)
        shutil.move(str(candidate), str(target_path))

    return target_path
