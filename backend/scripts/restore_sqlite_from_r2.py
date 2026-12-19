"""Descarga, descifra, verifica integridad y restaura un backup SQLite desde Cloudflare R2."""

from __future__ import annotations

import argparse
from pathlib import Path

from app.core.config import get_settings
from app.services.r2 import R2Service
from app.services.sqlite_backup import resolve_sqlite_path, restore_sqlite_from_r2


def main() -> None:
    parser = argparse.ArgumentParser(description="Restaurar backup cifrado de SQLite desde R2")
    parser.add_argument("--key", required=True, help="Clave del objeto .db.gz.enc en R2")
    parser.add_argument("--bucket", default=None, help="Bucket R2 origen (opcional)")
    parser.add_argument(
        "--output",
        default=None,
        help="Ruta destino del archivo SQLite (por defecto DATABASE_URL)",
    )
    args = parser.parse_args()

    settings = get_settings()
    r2 = R2Service(settings)
    target = (
        Path(args.output).resolve()
        if args.output
        else resolve_sqlite_path(settings.database_url)
    )
    restored = restore_sqlite_from_r2(
        settings=settings,
        s3_client=r2.client,
        object_key=args.key,
        target_path=target,
        bucket_name=args.bucket,
    )
    print(f"Backup restaurado y verificado correctamente en: {restored}")


if __name__ == "__main__":
    main()
