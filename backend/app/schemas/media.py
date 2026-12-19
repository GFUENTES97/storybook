from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator


def normalize_tags(tags: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for raw in tags:
        val = " ".join(raw.strip().split())
        if not val:
            continue
        key = val.casefold()
        if key not in seen:
            seen.add(key)
            cleaned.append(val[:48])
    return cleaned[:20]


class MediaPresignRequest(BaseModel):
    original_filename: str = Field(min_length=1, max_length=255)
    thumb_bytes: int = Field(gt=0, le=5 * 1024 * 1024)
    display_bytes: int = Field(gt=0, le=15 * 1024 * 1024)
    width: int = Field(gt=0, le=20000)
    height: int = Field(gt=0, le=20000)
    taken_at: datetime | None = None
    gps_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    gps_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    tags: list[str] = Field(default_factory=list)
    exif_metadata: dict[str, Any] = Field(default_factory=dict)

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str]) -> list[str]:
        return normalize_tags(value)


class MediaPresignResponse(BaseModel):
    asset_id: str
    thumb_put_url: str
    display_put_url: str
    thumb_url: str
    display_url: str
    cache_control: str


class MediaAssetOut(BaseModel):
    id: str
    original_filename: str
    thumb_url: str
    display_url: str
    thumb_bytes: int
    display_bytes: int
    total_bytes: int
    width: int
    height: int
    taken_at: datetime | None
    gps_lat: float | None
    gps_lng: float | None
    tags: list[str]
    exif_metadata: dict[str, Any]
    created_at: datetime


class MediaListResponse(BaseModel):
    items: list[MediaAssetOut]
    total: int
    all_tags: list[str]
    storage_used_bytes: int
    storage_quota_bytes: int


class MediaUpdateRequest(BaseModel):
    tags: list[str] | None = None
    gps_lat: float | None = Field(default=None, ge=-90.0, le=90.0)
    gps_lng: float | None = Field(default=None, ge=-180.0, le=180.0)
    clear_gps: bool = False
    taken_at: datetime | None = None

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: list[str] | None) -> list[str] | None:
        return normalize_tags(value) if value is not None else None


class MediaUsageReference(BaseModel):
    storybook_id: str
    storybook_title: str
    in_draft: bool
    in_published: bool


class MediaUsageOut(BaseModel):
    asset_id: str
    in_use: bool
    references: list[MediaUsageReference]
