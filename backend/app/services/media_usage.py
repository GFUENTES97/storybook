from __future__ import annotations

from sqlalchemy.orm import Session

from app.schemas.media import MediaUsageReference


def find_media_usage(db: Session, owner_id: str, asset_id: str) -> list[MediaUsageReference]:
    """Devuelve en qué storybooks (borrador o publicado) se referencia una foto."""
    # Se completa con Storybooks y Modules en Fase 3.
    _ = (db, owner_id, asset_id)
    return []
