from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.schemas.media import MediaAssetOut


class StorybookCreateRequest(BaseModel):
    title: str = Field(default="Nuevo storybook", min_length=1, max_length=200)
    subtitle: str | None = Field(default=None, max_length=1000)
    location_label: str | None = Field(default=None, max_length=160)
    date_label: str | None = Field(default=None, max_length=120)


class StorybookUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    subtitle: str | None = Field(default=None, max_length=1000)
    location_label: str | None = Field(default=None, max_length=160)
    date_label: str | None = Field(default=None, max_length=120)
    cover_media_id: str | None = None
    clear_cover: bool = False
    theme_config: dict[str, Any] | None = None


class ModuleOut(BaseModel):
    id: str
    type: str
    position: int
    content: dict[str, Any]
    updated_at: datetime


class ModuleCreateRequest(BaseModel):
    type: str = Field(min_length=1, max_length=40)
    position: int | None = Field(default=None, ge=0)
    content: dict[str, Any] = Field(default_factory=dict)


class ModuleUpdateRequest(BaseModel):
    content: dict[str, Any]


class ModuleReorderRequest(BaseModel):
    module_ids: list[str] = Field(min_length=1)


class ShareLinkOut(BaseModel):
    id: str
    token: str
    share_path: str
    is_active: bool
    expires_at: datetime | None
    created_at: datetime


class StorybookSummaryOut(BaseModel):
    id: str
    title: str
    subtitle: str | None
    location_label: str | None
    date_label: str | None
    cover_thumb_url: str | None
    module_count: int
    publish_status: Literal["draft", "unpublished_changes", "published"]
    draft_version: int
    published_version: int | None
    published_at: datetime | None
    active_share_count: int
    updated_at: datetime


class StorybookDetailOut(BaseModel):
    id: str
    title: str
    subtitle: str | None
    location_label: str | None
    date_label: str | None
    cover_media_id: str | None
    theme_config: dict[str, Any]
    publish_status: Literal["draft", "unpublished_changes", "published"]
    draft_version: int
    published_version: int | None
    published_at: datetime | None
    modules: list[ModuleOut]
    media_map: dict[str, MediaAssetOut]
    share_links: list[ShareLinkOut]
    updated_at: datetime


class AutoJourneyRequest(BaseModel):
    order_by: Literal["taken_at", "module_order"] = "taken_at"


class AutoJourneyResponse(BaseModel):
    pins: list[dict[str, Any]]
    skipped_without_gps: int


class PublicMediaItem(BaseModel):
    """Subconjunto público seguro: sin EXIF crudo ni GPS fuera de módulos de mapa."""

    id: str
    thumb_url: str
    display_url: str
    width: int
    height: int


class PublicStorybookOut(BaseModel):
    id: str
    title: str
    subtitle: str | None
    location_label: str | None
    date_label: str | None
    cover_media_id: str | None
    theme_config: dict[str, Any]
    published_at: datetime | None
    is_draft_preview: bool = False
    modules: list[dict[str, Any]]
    media_map: dict[str, PublicMediaItem]
