from __future__ import annotations

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.auth import User, ensure_utc, new_uuid, utcnow
from app.models.media import MediaAsset
from app.schemas.media import (
    MediaAssetOut,
    MediaListResponse,
    MediaPresignRequest,
    MediaPresignResponse,
    MediaUpdateRequest,
    MediaUsageOut,
)
from app.services.media_usage import find_media_usage
from app.services.r2 import IMMUTABLE_CACHE_CONTROL, R2Service

router = APIRouter(prefix="/media", tags=["media"])


def get_r2_service(settings: Annotated[Settings, Depends(get_settings)]) -> R2Service:
    return R2Service(settings=settings)


def serialize_media(asset: MediaAsset, r2: R2Service) -> MediaAssetOut:
    return MediaAssetOut(
        id=asset.id,
        original_filename=asset.original_filename,
        thumb_url=r2.build_public_url(asset.thumb_key),
        display_url=r2.build_public_url(asset.display_key),
        thumb_bytes=asset.thumb_bytes,
        display_bytes=asset.display_bytes,
        total_bytes=asset.total_bytes,
        width=asset.width,
        height=asset.height,
        taken_at=ensure_utc(asset.taken_at) if asset.taken_at else None,
        gps_lat=asset.gps_lat,
        gps_lng=asset.gps_lng,
        tags=list(asset.tags or []),
        exif_metadata=dict(asset.exif_metadata or {}),
        created_at=ensure_utc(asset.created_at),
    )


@router.post("/presign", response_model=MediaPresignResponse, status_code=status.HTTP_201_CREATED)
def presign_upload(
    payload: MediaPresignRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> MediaPresignResponse:
    if (payload.gps_lat is None) != (payload.gps_lng is None):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Las coordenadas GPS deben incluir latitud y longitud juntas.",
        )

    requested_bytes = payload.thumb_bytes + payload.display_bytes
    pending_bytes = db.scalar(
        select(func.coalesce(func.sum(MediaAsset.thumb_bytes + MediaAsset.display_bytes), 0)).where(
            MediaAsset.owner_id == current_user.id,
            MediaAsset.status == "pending",
        )
    )
    projected = current_user.storage_used_bytes + int(pending_bytes or 0) + requested_bytes
    if projected > current_user.storage_quota_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=(
                "Has alcanzado tu cuota de almacenamiento. "
                "Contacta con el administrador o elimina fotos."
            ),
        )

    asset_id = new_uuid()
    thumb_key = r2.build_variant_key(current_user.id, asset_id, "thumb")
    display_key = r2.build_variant_key(current_user.id, asset_id, "display")

    thumb_put_url = r2.generate_presigned_put_url(
        thumb_key, content_length=payload.thumb_bytes, content_type="image/webp"
    )
    display_put_url = r2.generate_presigned_put_url(
        display_key, content_length=payload.display_bytes, content_type="image/webp"
    )

    asset = MediaAsset(
        id=asset_id,
        owner_id=current_user.id,
        status="pending",
        original_filename=payload.original_filename.strip(),
        thumb_key=thumb_key,
        display_key=display_key,
        thumb_bytes=payload.thumb_bytes,
        display_bytes=payload.display_bytes,
        width=payload.width,
        height=payload.height,
        taken_at=ensure_utc(payload.taken_at) if payload.taken_at else None,
        gps_lat=payload.gps_lat,
        gps_lng=payload.gps_lng,
        tags=payload.tags,
        exif_metadata=payload.exif_metadata,
    )
    db.add(asset)
    db.commit()

    return MediaPresignResponse(
        asset_id=asset_id,
        thumb_put_url=thumb_put_url,
        display_put_url=display_put_url,
        thumb_url=r2.build_public_url(thumb_key),
        display_url=r2.build_public_url(display_key),
        cache_control=IMMUTABLE_CACHE_CONTROL,
    )


@router.post("/{asset_id}/confirm", response_model=MediaAssetOut)
def confirm_upload(
    asset_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> MediaAssetOut:
    asset = db.get(MediaAsset, asset_id)
    if asset is None or asset.owner_id != current_user.id or asset.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto no encontrada.")

    if asset.status == "ready":
        return serialize_media(asset, r2)

    if current_user.storage_used_bytes + asset.total_bytes > current_user.storage_quota_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Cuota de almacenamiento superada.",
        )

    asset.status = "ready"
    current_user.storage_used_bytes += asset.total_bytes
    db.commit()
    db.refresh(asset)
    return serialize_media(asset, r2)


@router.get("", response_model=MediaListResponse)
def list_media(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
    tag: str | None = Query(default=None),
    has_gps: bool | None = Query(default=None),
    q: str | None = Query(default=None),
    sort: Literal["taken_at", "created_at"] = Query(default="taken_at"),
    limit: int = Query(default=60, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> MediaListResponse:
    all_ready = list(
        db.scalars(
            select(MediaAsset).where(
                MediaAsset.owner_id == current_user.id,
                MediaAsset.status == "ready",
            )
        )
    )

    tag_map: dict[str, str] = {}
    for item in all_ready:
        for t in item.tags or []:
            tag_map.setdefault(t.casefold(), t)
    all_tags = sorted(tag_map.values(), key=str.casefold)

    filtered = all_ready
    if tag:
        target_tag = tag.strip().casefold()
        filtered = [
            item for item in filtered if any(t.casefold() == target_tag for t in (item.tags or []))
        ]
    if has_gps is True:
        filtered = [
            item for item in filtered if item.gps_lat is not None and item.gps_lng is not None
        ]
    elif has_gps is False:
        filtered = [item for item in filtered if item.gps_lat is None or item.gps_lng is None]
    if q:
        needle = q.strip().casefold()
        filtered = [
            item
            for item in filtered
            if needle in item.original_filename.casefold()
            or any(needle in t.casefold() for t in (item.tags or []))
        ]

    if sort == "taken_at":
        filtered.sort(
            key=lambda a: ensure_utc(a.taken_at or a.created_at),
            reverse=True,
        )
    else:
        filtered.sort(key=lambda a: ensure_utc(a.created_at), reverse=True)

    total = len(filtered)
    page = filtered[offset : offset + limit]

    return MediaListResponse(
        items=[serialize_media(a, r2) for a in page],
        total=total,
        all_tags=all_tags,
        storage_used_bytes=current_user.storage_used_bytes,
        storage_quota_bytes=current_user.storage_quota_bytes,
    )


@router.patch("/{asset_id}", response_model=MediaAssetOut)
def update_media(
    asset_id: str,
    payload: MediaUpdateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> MediaAssetOut:
    asset = db.get(MediaAsset, asset_id)
    if asset is None or asset.owner_id != current_user.id or asset.status != "ready":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto no encontrada.")

    if payload.tags is not None:
        asset.tags = payload.tags
    if payload.clear_gps:
        asset.gps_lat = None
        asset.gps_lng = None
    elif payload.gps_lat is not None or payload.gps_lng is not None:
        if payload.gps_lat is None or payload.gps_lng is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Debes indicar tanto latitud como longitud.",
            )
        asset.gps_lat = payload.gps_lat
        asset.gps_lng = payload.gps_lng
    if payload.taken_at is not None:
        asset.taken_at = ensure_utc(payload.taken_at)

    db.commit()
    db.refresh(asset)
    return serialize_media(asset, r2)


@router.get("/{asset_id}/usage", response_model=MediaUsageOut)
def get_media_usage(
    asset_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> MediaUsageOut:
    asset = db.get(MediaAsset, asset_id)
    if asset is None or asset.owner_id != current_user.id or asset.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto no encontrada.")
    refs = find_media_usage(db, current_user.id, asset.id)
    return MediaUsageOut(asset_id=asset.id, in_use=len(refs) > 0, references=refs)


@router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_media(
    asset_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    asset = db.get(MediaAsset, asset_id)
    if asset is None or asset.owner_id != current_user.id or asset.status == "deleted":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Foto no encontrada.")

    was_ready = asset.status == "ready"
    asset.status = "deleted"
    asset.deleted_at = utcnow()
    if was_ready:
        current_user.storage_used_bytes = max(
            0, current_user.storage_used_bytes - asset.total_bytes
        )
    db.commit()
