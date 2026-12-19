from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.storybook import Storybook
from app.schemas.media import MediaUsageReference
from app.schemas.modules import extract_media_ids_from_module


def _snapshot_uses_media(snapshot: dict | None, asset_id: str) -> bool:
    if not snapshot:
        return False
    if snapshot.get("cover_media_id") == asset_id:
        return True
    for mod in snapshot.get("modules") or []:
        if not isinstance(mod, dict):
            continue
        mtype = mod.get("type")
        mcontent = mod.get("content")
        if isinstance(mtype, str) and isinstance(mcontent, dict):
            if asset_id in extract_media_ids_from_module(mtype, mcontent):
                return True
    return False


def find_media_usage(db: Session, owner_id: str, asset_id: str) -> list[MediaUsageReference]:
    """Comprueba referencias de una foto tanto en borradores como en versiones publicadas."""
    storybooks = list(
        db.scalars(
            select(Storybook)
            .where(Storybook.owner_id == owner_id)
            .options(selectinload(Storybook.modules))
        )
    )
    refs: list[MediaUsageReference] = []
    for sb in storybooks:
        in_draft = sb.cover_media_id == asset_id or any(
            asset_id in extract_media_ids_from_module(m.type, m.content or {})
            for m in sb.modules
        )
        in_published = _snapshot_uses_media(sb.published_snapshot, asset_id)
        if in_draft or in_published:
            refs.append(
                MediaUsageReference(
                    storybook_id=sb.id,
                    storybook_title=sb.title,
                    in_draft=in_draft,
                    in_published=in_published,
                )
            )
    return refs
