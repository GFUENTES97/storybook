from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
def healthcheck(
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, object]:
    db.execute(text("SELECT 1")).scalar_one()
    journal_mode = db.execute(text("PRAGMA journal_mode")).scalar_one()
    foreign_keys = bool(db.execute(text("PRAGMA foreign_keys")).scalar_one())

    return {
        "status": "ok",
        "app": settings.app_name,
        "env": settings.app_env,
        "version": settings.app_version,
        "db": "ok",
        "journal_mode": str(journal_mode).lower(),
        "foreign_keys": foreign_keys,
        "r2_configured": settings.r2_configured,
    }
