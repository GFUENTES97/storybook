from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.auth import new_uuid, utcnow
from app.models.base import Base


class MediaAsset(Base):
    __tablename__ = "media_assets"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending", index=True)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)

    thumb_key: Mapped[str] = mapped_column(String(512), nullable=False)
    display_key: Mapped[str] = mapped_column(String(512), nullable=False)
    original_key: Mapped[str | None] = mapped_column(String(512), nullable=True)

    thumb_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    display_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    original_bytes: Mapped[int | None] = mapped_column(BigInteger, nullable=True)

    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)

    taken_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    gps_lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    gps_lng: Mapped[float | None] = mapped_column(Float, nullable=True)

    tags: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    exif_metadata: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    @property
    def total_bytes(self) -> int:
        return self.thumb_bytes + self.display_bytes + (self.original_bytes or 0)
