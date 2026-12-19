"""Ejecuta un backup online cifrado (AES-256-GCM) de SQLite y lo sube a Cloudflare R2."""

from __future__ import annotations

import argparse
import json

from app.core.config import get_settings
from app.services.r2 import R2Service
from app.services.sqlite_backup import backup_sqlite_to_r2


def main() -> None:
    parser = argparse.ArgumentParser(description="Backup cifrado de SQLite hacia Cloudflare R2")
    parser.add_argument(
        "--bucket",
        default=None,
        help="Bucket R2 destino (por defecto R2_BACKUP_BUCKET_NAME; recomendado bucket privado)",
    )
    parser.add_argument(
        "--retention-days",
        type=int,
        default=30,
        help="Días de retención en R2 (por defecto 30)",
    )
    args = parser.parse_args()

    settings = get_settings()
    r2 = R2Service(settings)
    result = backup_sqlite_to_r2(
        settings=settings,
        s3_client=r2.client,
        bucket_name=args.bucket,
        retention_days=args.retention_days,
    )
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
