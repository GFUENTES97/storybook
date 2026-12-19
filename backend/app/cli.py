"""CLI administrativa para Storybook (p. ej. creación idempotente del admin inicial)."""

from __future__ import annotations

import argparse
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.auth import User
from app.services.media_cleanup import purge_expired_media
from app.services.r2 import R2Service


def create_or_update_admin(
    db: Session,
    *,
    email: str,
    password: str,
    display_name: str,
    quota_bytes: int | None = None,
    update_existing: bool = False,
) -> tuple[User, bool]:
    normalized_email = email.strip().lower()
    if len(password) < 8:
        raise ValueError("La contraseña debe tener al menos 8 caracteres.")

    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        if update_existing:
            existing.display_name = display_name.strip() or existing.display_name
            existing.password_hash = hash_password(password)
            existing.role = "admin"
            existing.is_active = True
            if quota_bytes is not None:
                existing.storage_quota_bytes = quota_bytes
            db.commit()
            db.refresh(existing)
        return existing, False

    settings = get_settings()
    admin = User(
        email=normalized_email,
        display_name=display_name.strip() or "Administrador",
        password_hash=hash_password(password),
        role="admin",
        storage_quota_bytes=quota_bytes or settings.default_user_quota_bytes,
        storage_used_bytes=0,
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin, True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli", description="CLI de Storybook")
    subparsers = parser.add_subparsers(dest="command", required=True)

    admin_parser = subparsers.add_parser("create-admin", help="Crea el usuario admin inicial")
    admin_parser.add_argument("--email", required=True, help="Correo del administrador")
    admin_parser.add_argument("--password", required=True, help="Contraseña (mín. 8 caracteres)")
    admin_parser.add_argument("--name", default="Administrador", help="Nombre visible")
    admin_parser.add_argument(
        "--quota-mb",
        type=int,
        default=1024,
        help="Cuota inicial en MiB (por defecto 1024 = 1 GiB)",
    )
    admin_parser.add_argument(
        "--update",
        action="store_true",
        help="Actualiza contraseña/rol si el usuario ya existe",
    )

    subparsers.add_parser(
        "cleanup-media",
        help="Purga subidas pendientes >24h y elementos en papelera >30 días en R2",
    )

    args = parser.parse_args(argv)
    if args.command == "create-admin":
        with SessionLocal() as db:
            user, created = create_or_update_admin(
                db,
                email=args.email,
                password=args.password,
                display_name=args.name,
                quota_bytes=args.quota_mb * 1024 * 1024,
                update_existing=args.update,
            )
        status_label = "creado" if created else ("actualizado" if args.update else "ya existente")
        print(
            f"Admin {status_label}: {user.email} "
            f"(id={user.id}, cuota={user.storage_quota_bytes} B)"
        )
    elif args.command == "cleanup-media":
        with SessionLocal() as db:
            stats = purge_expired_media(db, R2Service())
        print(
            f"Limpieza completada: {stats['purged_assets']} activos, "
            f"{stats['deleted_r2_objects']} objetos eliminados de R2."
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
