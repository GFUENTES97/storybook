from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.media import get_r2_service, serialize_media
from app.core.database import get_db
from app.core.security import generate_token, get_current_user
from app.models.auth import User, ensure_utc, new_uuid, utcnow
from app.models.media import MediaAsset
from app.models.storybook import ShareLink, Storybook, StorybookModule
from app.schemas.modules import extract_media_ids_from_module, validate_module_content
from app.schemas.storybook import (
    AutoJourneyRequest,
    AutoJourneyResponse,
    ModuleCreateRequest,
    ModuleOut,
    ModuleReorderRequest,
    ModuleUpdateRequest,
    PublicMediaItem,
    PublicStorybookOut,
    ShareLinkOut,
    StorybookCreateRequest,
    StorybookDetailOut,
    StorybookSummaryOut,
    StorybookUpdateRequest,
)
from app.services.r2 import R2Service

router = APIRouter(prefix="/storybooks", tags=["storybooks"])


def _publish_status(sb: Storybook) -> Literal["draft", "unpublished_changes", "published"]:
    if sb.published_snapshot is None or sb.published_version is None:
        return "draft"
    if sb.draft_version > sb.published_version:
        return "unpublished_changes"
    return "published"


def _get_owned_storybook(db: Session, owner_id: str, storybook_id: str) -> Storybook:
    sb = db.scalar(
        select(Storybook)
        .where(Storybook.id == storybook_id, Storybook.owner_id == owner_id)
        .options(selectinload(Storybook.modules), selectinload(Storybook.share_links))
    )
    if sb is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Storybook no encontrado."
        )
    return sb


def _collect_media_ids(sb: Storybook) -> set[str]:
    ids: set[str] = set()
    if sb.cover_media_id:
        ids.add(sb.cover_media_id)
    for mod in sb.modules:
        ids |= extract_media_ids_from_module(mod.type, mod.content or {})
    return ids


def _serialize_share(link: ShareLink) -> ShareLinkOut:
    return ShareLinkOut(
        id=link.id,
        token=link.token,
        share_path=f"/s/{link.token}",
        is_active=link.is_active,
        expires_at=ensure_utc(link.expires_at) if link.expires_at else None,
        created_at=ensure_utc(link.created_at),
    )


def _serialize_detail(db: Session, sb: Storybook, r2: R2Service) -> StorybookDetailOut:
    media_ids = _collect_media_ids(sb)
    media_map = {}
    if media_ids:
        assets = db.scalars(
            select(MediaAsset).where(
                MediaAsset.id.in_(media_ids),
                MediaAsset.owner_id == sb.owner_id,
                MediaAsset.status == "ready",
            )
        )
        for asset in assets:
            media_map[asset.id] = serialize_media(asset, r2)

    ordered_modules = sorted(sb.modules, key=lambda m: m.position)
    ordered_shares = sorted(sb.share_links, key=lambda s: ensure_utc(s.created_at), reverse=True)

    return StorybookDetailOut(
        id=sb.id,
        title=sb.title,
        subtitle=sb.subtitle,
        location_label=sb.location_label,
        date_label=sb.date_label,
        cover_media_id=sb.cover_media_id,
        theme_config=dict(sb.theme_config or {}),
        publish_status=_publish_status(sb),
        draft_version=sb.draft_version,
        published_version=sb.published_version,
        published_at=ensure_utc(sb.published_at) if sb.published_at else None,
        modules=[
            ModuleOut(
                id=m.id,
                type=m.type,
                position=m.position,
                content=dict(m.content or {}),
                updated_at=ensure_utc(m.updated_at),
            )
            for m in ordered_modules
        ],
        media_map=media_map,
        share_links=[_serialize_share(s) for s in ordered_shares],
        updated_at=ensure_utc(sb.updated_at),
    )


@router.get("", response_model=list[StorybookSummaryOut])
def list_storybooks(
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> list[StorybookSummaryOut]:
    storybooks = list(
        db.scalars(
            select(Storybook)
            .where(Storybook.owner_id == current_user.id)
            .options(selectinload(Storybook.modules), selectinload(Storybook.share_links))
            .order_by(Storybook.updated_at.desc())
        )
    )
    cover_ids = {sb.cover_media_id for sb in storybooks if sb.cover_media_id}
    covers: dict[str, str] = {}
    if cover_ids:
        for asset in db.scalars(
            select(MediaAsset).where(
                MediaAsset.id.in_(cover_ids),
                MediaAsset.owner_id == current_user.id,
                MediaAsset.status == "ready",
            )
        ):
            covers[asset.id] = r2.build_public_url(asset.thumb_key)

    return [
        StorybookSummaryOut(
            id=sb.id,
            title=sb.title,
            subtitle=sb.subtitle,
            location_label=sb.location_label,
            date_label=sb.date_label,
            cover_thumb_url=covers.get(sb.cover_media_id) if sb.cover_media_id else None,
            module_count=len(sb.modules),
            publish_status=_publish_status(sb),
            draft_version=sb.draft_version,
            published_version=sb.published_version,
            published_at=ensure_utc(sb.published_at) if sb.published_at else None,
            active_share_count=sum(1 for s in sb.share_links if s.is_active),
            updated_at=ensure_utc(sb.updated_at),
        )
        for sb in storybooks
    ]


@router.post("", response_model=StorybookDetailOut, status_code=status.HTTP_201_CREATED)
def create_storybook(
    payload: StorybookCreateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> StorybookDetailOut:
    sb = Storybook(
        owner_id=current_user.id,
        title=payload.title.strip(),
        subtitle=payload.subtitle.strip() if payload.subtitle else None,
        location_label=payload.location_label.strip() if payload.location_label else None,
        date_label=payload.date_label.strip() if payload.date_label else None,
        theme_config={"accent": "gold"},
        draft_version=1,
    )
    db.add(sb)
    db.commit()
    loaded = _get_owned_storybook(db, current_user.id, sb.id)
    return _serialize_detail(db, loaded, r2)


@router.get("/{storybook_id}", response_model=StorybookDetailOut)
def get_storybook(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> StorybookDetailOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    return _serialize_detail(db, sb, r2)


@router.patch("/{storybook_id}", response_model=StorybookDetailOut)
def update_storybook(
    storybook_id: str,
    payload: StorybookUpdateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> StorybookDetailOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    if payload.title is not None:
        sb.title = payload.title.strip()
    if payload.subtitle is not None:
        sb.subtitle = payload.subtitle.strip() or None
    if payload.location_label is not None:
        sb.location_label = payload.location_label.strip() or None
    if payload.date_label is not None:
        sb.date_label = payload.date_label.strip() or None
    if payload.clear_cover:
        sb.cover_media_id = None
    elif payload.cover_media_id is not None:
        cover = db.get(MediaAsset, payload.cover_media_id)
        if cover is None or cover.owner_id != current_user.id or cover.status != "ready":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Foto de portada no válida.",
            )
        sb.cover_media_id = cover.id
    if payload.theme_config is not None:
        sb.theme_config = payload.theme_config

    sb.draft_version += 1
    sb.updated_at = utcnow()
    db.commit()
    loaded = _get_owned_storybook(db, current_user.id, sb.id)
    return _serialize_detail(db, loaded, r2)


@router.delete("/{storybook_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_storybook(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    db.delete(sb)
    db.commit()


@router.post(
    "/{storybook_id}/modules", response_model=ModuleOut, status_code=status.HTTP_201_CREATED
)
def create_module(
    storybook_id: str,
    payload: ModuleCreateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ModuleOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    try:
        validated = validate_module_content(payload.type, payload.content)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    ordered = sorted(sb.modules, key=lambda m: m.position)
    insert_at = payload.position if payload.position is not None else len(ordered)
    insert_at = max(0, min(insert_at, len(ordered)))

    for idx, existing in enumerate(ordered):
        if idx >= insert_at:
            existing.position = idx + 1

    module = StorybookModule(
        storybook_id=sb.id,
        type=payload.type,
        position=insert_at,
        content=validated,
        updated_at=utcnow(),
    )
    db.add(module)
    sb.draft_version += 1
    sb.updated_at = utcnow()
    db.commit()
    db.refresh(module)

    return ModuleOut(
        id=module.id,
        type=module.type,
        position=module.position,
        content=dict(module.content),
        updated_at=ensure_utc(module.updated_at),
    )


@router.patch("/{storybook_id}/modules/{module_id}", response_model=ModuleOut)
def update_module(
    storybook_id: str,
    module_id: str,
    payload: ModuleUpdateRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ModuleOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    mod = next((m for m in sb.modules if m.id == module_id), None)
    if mod is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Módulo no encontrado.")

    try:
        validated = validate_module_content(mod.type, payload.content)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc

    mod.content = validated
    mod.updated_at = utcnow()
    sb.draft_version += 1
    sb.updated_at = utcnow()
    db.commit()
    db.refresh(mod)

    return ModuleOut(
        id=mod.id,
        type=mod.type,
        position=mod.position,
        content=dict(mod.content),
        updated_at=ensure_utc(mod.updated_at),
    )


@router.delete("/{storybook_id}/modules/{module_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_module(
    storybook_id: str,
    module_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> None:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    mod = next((m for m in sb.modules if m.id == module_id), None)
    if mod is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Módulo no encontrado.")

    db.delete(mod)
    remaining = sorted((m for m in sb.modules if m.id != module_id), key=lambda m: m.position)
    for idx, item in enumerate(remaining):
        item.position = idx
    sb.draft_version += 1
    sb.updated_at = utcnow()
    db.commit()


@router.put("/{storybook_id}/modules/reorder", response_model=list[ModuleOut])
def reorder_modules(
    storybook_id: str,
    payload: ModuleReorderRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[ModuleOut]:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    by_id = {m.id: m for m in sb.modules}
    if set(payload.module_ids) != set(by_id.keys()) or len(payload.module_ids) != len(by_id):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La lista de módulos no coincide con los módulos del storybook.",
        )

    for idx, mid in enumerate(payload.module_ids):
        by_id[mid].position = idx
    sb.draft_version += 1
    sb.updated_at = utcnow()
    db.commit()

    ordered = [by_id[mid] for mid in payload.module_ids]
    return [
        ModuleOut(
            id=m.id,
            type=m.type,
            position=m.position,
            content=dict(m.content),
            updated_at=ensure_utc(m.updated_at),
        )
        for m in ordered
    ]


@router.post("/{storybook_id}/auto-journey", response_model=AutoJourneyResponse)
def generate_auto_journey(
    storybook_id: str,
    payload: AutoJourneyRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> AutoJourneyResponse:
    """Genera pines ordenados automáticamente a partir del GPS EXIF de las fotos del storybook."""
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    ordered_modules = sorted(sb.modules, key=lambda m: m.position)

    # Recolectar (media_id, module_id, caption_hint, module_order_idx) sin duplicar misma foto
    ordered_refs: list[tuple[str, str | None, str, int]] = []
    seen_media: set[str] = set()
    seq = 0

    if sb.cover_media_id:
        seen_media.add(sb.cover_media_id)
        ordered_refs.append((sb.cover_media_id, None, sb.title, seq))
        seq += 1

    for mod in ordered_modules:
        content = mod.content or {}
        if mod.type == "photo":
            mid = content.get("media_id")
            if isinstance(mid, str) and mid and mid not in seen_media:
                seen_media.add(mid)
                ordered_refs.append((mid, mod.id, str(content.get("caption") or ""), seq))
                seq += 1
        elif mod.type == "gallery":
            for item in content.get("items") or []:
                if not isinstance(item, dict):
                    continue
                mid = item.get("media_id")
                if isinstance(mid, str) and mid and mid not in seen_media:
                    seen_media.add(mid)
                    ordered_refs.append((mid, mod.id, str(item.get("caption") or ""), seq))
                    seq += 1

    if not ordered_refs:
        return AutoJourneyResponse(pins=[], skipped_without_gps=0)

    assets = {
        a.id: a
        for a in db.scalars(
            select(MediaAsset).where(
                MediaAsset.id.in_(seen_media),
                MediaAsset.owner_id == current_user.id,
                MediaAsset.status == "ready",
            )
        )
    }

    candidates: list[tuple[MediaAsset, str | None, str, int]] = []
    skipped = 0
    for mid, mod_id, caption, order_idx in ordered_refs:
        asset = assets.get(mid)
        if asset is None:
            continue
        if asset.gps_lat is None or asset.gps_lng is None:
            skipped += 1
            continue
        candidates.append((asset, mod_id, caption, order_idx))

    if payload.order_by == "taken_at":
        candidates.sort(
            key=lambda entry: (
                ensure_utc(entry[0].taken_at or entry[0].created_at),
                entry[3],
            )
        )
    else:
        candidates.sort(key=lambda entry: entry[3])

    pins: list[dict[str, Any]] = []
    for idx, (asset, mod_id, caption, _) in enumerate(candidates):
        title = caption.strip() or asset.original_filename.rsplit(".", 1)[0]
        date_desc = (
            ensure_utc(asset.taken_at).strftime("%d/%m/%Y %H:%M") if asset.taken_at else ""
        )
        pins.append(
            {
                "id": new_uuid(),
                "lng": asset.gps_lng,
                "lat": asset.gps_lat,
                "title": title[:160],
                "description": date_desc,
                "media_id": asset.id,
                "target_module_id": mod_id,
                "order": idx,
            }
        )

    return AutoJourneyResponse(pins=pins, skipped_without_gps=skipped)


@router.post("/{storybook_id}/publish", response_model=StorybookDetailOut)
def publish_storybook(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> StorybookDetailOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    ordered_modules = sorted(sb.modules, key=lambda m: m.position)

    sb.published_snapshot = {
        "title": sb.title,
        "subtitle": sb.subtitle,
        "location_label": sb.location_label,
        "date_label": sb.date_label,
        "cover_media_id": sb.cover_media_id,
        "theme_config": dict(sb.theme_config or {}),
        "modules": [
            {
                "id": m.id,
                "type": m.type,
                "position": m.position,
                "content": dict(m.content or {}),
            }
            for m in ordered_modules
        ],
    }
    sb.published_version = sb.draft_version
    sb.published_at = utcnow()
    db.commit()
    loaded = _get_owned_storybook(db, current_user.id, sb.id)
    return _serialize_detail(db, loaded, r2)


@router.get("/{storybook_id}/preview", response_model=PublicStorybookOut)
def preview_draft(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    r2: Annotated[R2Service, Depends(get_r2_service)],
) -> PublicStorybookOut:
    """Vista previa del borrador actual (solo para el propietario autenticado)."""
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    ordered_modules = sorted(sb.modules, key=lambda m: m.position)
    media_ids = _collect_media_ids(sb)
    media_map: dict[str, PublicMediaItem] = {}
    if media_ids:
        for asset in db.scalars(
            select(MediaAsset).where(
                MediaAsset.id.in_(media_ids),
                MediaAsset.owner_id == current_user.id,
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
        title=sb.title,
        subtitle=sb.subtitle,
        location_label=sb.location_label,
        date_label=sb.date_label,
        cover_media_id=sb.cover_media_id,
        theme_config=dict(sb.theme_config or {}),
        published_at=ensure_utc(sb.published_at) if sb.published_at else None,
        is_draft_preview=True,
        modules=[
            {
                "id": m.id,
                "type": m.type,
                "position": m.position,
                "content": dict(m.content or {}),
            }
            for m in ordered_modules
        ],
        media_map=media_map,
    )


@router.get("/{storybook_id}/shares", response_model=list[ShareLinkOut])
def list_share_links(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> list[ShareLinkOut]:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    ordered = sorted(sb.share_links, key=lambda s: ensure_utc(s.created_at), reverse=True)
    return [_serialize_share(s) for s in ordered]


@router.post(
    "/{storybook_id}/shares", response_model=ShareLinkOut, status_code=status.HTTP_201_CREATED
)
def create_share_link(
    storybook_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ShareLinkOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    link = ShareLink(
        storybook_id=sb.id,
        token=generate_token(32),
        is_active=True,
    )
    db.add(link)
    db.commit()
    db.refresh(link)
    return _serialize_share(link)


@router.delete("/{storybook_id}/shares/{share_id}", response_model=ShareLinkOut)
def revoke_share_link(
    storybook_id: str,
    share_id: str,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)],
) -> ShareLinkOut:
    sb = _get_owned_storybook(db, current_user.id, storybook_id)
    link = next((s for s in sb.share_links if s.id == share_id), None)
    if link is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Enlace compartido no encontrado."
        )
    link.is_active = False
    db.commit()
    db.refresh(link)
    return _serialize_share(link)
