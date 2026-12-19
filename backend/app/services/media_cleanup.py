from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.auth import ensure_utc, utcnow
from app.models.media import MediaAsset
from app.services.r2 import R2Service


def purge_expired_media(
    db: Session,
    r2: R2Service,
    *,
    pending_hours: int = 24,
    soft_delete_days: int = 30,
) -> dict[str, int]:
    now = utcnow()
    pending_cutoff = now - timedelta(hours=pending_hours)
    deleted_cutoff = now - timedelta(days=soft_delete_days)

    candidates = list(
        db.scalars(select(MediaAsset).where(MediaAsset.status.in_(["pending", "deleted"])))
    )
    to_purge: list[MediaAsset] = []
    for asset in candidates:
        if asset.status == "pending" and ensure_utc(asset.created_at) <= pending_cutoff:
            to_purge.append(asset)
        elif (
            asset.status == "deleted"
            and asset.deleted_at is not None
            and ensure_utc(asset.deleted_at) <= deleted_cutoff
        ):
            to_purge.append(asset)

    keys: list[str] = []
    for asset in to_purge:
        keys.extend([asset.thumb_key, asset.display_key])
        if asset.original_key:
            keys.append(asset.original_key)

    if keys:
        r2.delete_objects(keys)
    for asset in to_purge:
        db.delete(asset)
    if to_purge:
        db.commit()

    return {"purged_assets": len(to_purge), "deleted_r2_objects": len(keys)}
