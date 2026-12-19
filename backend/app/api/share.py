from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.media import get_r2_service
from app.core.database import get_db
from app.models.auth import ensure_utc, utcnow
from app.models.media import MediaAsset
from app.models.storybook import ShareLink, Storybook
from app.schemas.modules import extract_media_ids_from_module
from app.schemas.storybook import PublicMediaItem, PublicStorybookOut
from app.services.r2 import R2Service

router = APIRouter(prefix="/share", tags=["share"])


@router.get("/{token}", response_model=PublicStorybookOut)
def get_shared_storybook(
    token: str,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> PublicStorybookOut:
    response.headers["X-Robots-Tag"] = "noindex, nofollow"

    link = db.scalar(select(ShareLink).where(ShareLink.token == token.strip()))
    if link is None or not link.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Este enlace no existe o ha sido revocado.",
        )
    if link.expires_at is not None and ensure_utc(link.expires_at) <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Este enlace compartido ha caducado.",
        )

    sb = db.get(Storybook, link.storybook_id)
    if sb is None or sb.published_snapshot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Este storybook todavía no ha sido publicado.",
        )

    snap = sb.published_snapshot
    modules = list(snap.get("modules") or [])

    media_ids: set[str] = set()
    cover_id = snap.get("cover_media_id")
    if isinstance(cover_id, str) and cover_id:
        media_ids.add(cover_id)
    for mod in modules:
        if isinstance(mod, dict):
            mtype = mod.get("type")
            mcontent = mod.get("content")
            if isinstance(mtype, str) and isinstance(mcontent, dict):
                media_ids |= extract_media_ids_from_module(mtype, mcontent)

    # Solo exponer URLs y dimensiones (sin GPS ni EXIF crudo fuera de módulos de mapa)
    media_map: dict[str, PublicMediaItem] = {}
    if media_ids:
        for asset in db.scalars(
            select(MediaAsset).where(
                MediaAsset.id.in_(media_ids),
                MediaAsset.owner_id == sb.owner_id,
                MediaAsset.status == "ready",
            )
        ):
            media_map[asset.id] = PublicMediaItem(
                id=asset.id,
                thumb_url=r2.build_public_url(asset.thumb_key),
                display_url=r2.build_public_url(asset.display_key),
                width=asset.width,
                height=asset.height,
            )

    return PublicStorybookOut(
        id=sb.id,
        title=str(snap.get("title") or sb.title),
        subtitle=snap.get("subtitle"),
        location_label=snap.get("location_label"),
        date_label=snap.get("date_label"),
        cover_media_id=cover_id,
        theme_config=dict(snap.get("theme_config") or {}),
        published_at=ensure_utc(sb.published_at) if sb.published_at else None,
        is_draft_preview=False,
        modules=modules,
        media_map=media_map,
    )
