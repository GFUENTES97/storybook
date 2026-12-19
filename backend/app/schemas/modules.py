"""Registro extensible de módulos de Storybook.

Para añadir un nuevo tipo de módulo en futuras versiones:
1. Definir su modelo Pydantic heredando de BaseModel.
2. Registrarlo en `MODULE_REGISTRY` con su extractor de media_ids.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, Field


class PhotoPin(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    x_pct: float = Field(ge=0.0, le=100.0)
    y_pct: float = Field(ge=0.0, le=100.0)
    title: str = Field(default="", max_length=120)
    text: str = Field(default="", max_length=1000)


class TextModuleContent(BaseModel):
    style: Literal["chapter", "editorial", "quote", "card", "divider"] = "editorial"
    heading: str = Field(default="", max_length=200)
    body: str = Field(default="", max_length=15000)


class PhotoModuleContent(BaseModel):
    media_id: str | None = None
    caption: str = Field(default="", max_length=500)
    side_text: str = Field(default="", max_length=5000)
    layout: Literal["full", "centered", "split_left", "split_right"] = "centered"
    pins: list[PhotoPin] = Field(default_factory=list)


class GalleryItem(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    media_id: str = Field(min_length=1, max_length=64)
    caption: str = Field(default="", max_length=500)
    pins: list[PhotoPin] = Field(default_factory=list)


class GalleryModuleContent(BaseModel):
    layout: Literal["grid", "masonry", "carousel"] = "grid"
    caption: str = Field(default="", max_length=500)
    items: list[GalleryItem] = Field(default_factory=list)


class MapPin(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    lng: float = Field(ge=-180.0, le=180.0)
    lat: float = Field(ge=-90.0, le=90.0)
    title: str = Field(default="", max_length=160)
    description: str = Field(default="", max_length=1000)
    media_id: str | None = None
    target_module_id: str | None = None
    order: int = Field(default=0, ge=0)


class MapModuleContent(BaseModel):
    title: str = Field(default="", max_length=200)
    style: Literal["dark", "liberty", "positron"] = "dark"
    mode: Literal["custom", "auto_journey"] = "custom"
    order_by: Literal["taken_at", "module_order"] = "taken_at"
    show_route: bool = True
    pins: list[MapPin] = Field(default_factory=list)


@dataclass(frozen=True)
class ModuleTypeSpec:
    type_name: str
    schema: type[BaseModel]
    extract_media_ids: Callable[[dict[str, Any]], set[str]]


def _extract_photo_media(content: dict[str, Any]) -> set[str]:
    mid = content.get("media_id")
    return {mid} if isinstance(mid, str) and mid else set()


def _extract_gallery_media(content: dict[str, Any]) -> set[str]:
    ids: set[str] = set()
    for item in content.get("items") or []:
        if isinstance(item, dict):
            mid = item.get("media_id")
            if isinstance(mid, str) and mid:
                ids.add(mid)
    return ids


def _extract_map_media(content: dict[str, Any]) -> set[str]:
    ids: set[str] = set()
    for pin in content.get("pins") or []:
        if isinstance(pin, dict):
            mid = pin.get("media_id")
            if isinstance(mid, str) and mid:
                ids.add(mid)
    return ids


MODULE_REGISTRY: dict[str, ModuleTypeSpec] = {
    "text": ModuleTypeSpec(
        type_name="text",
        schema=TextModuleContent,
        extract_media_ids=lambda _: set(),
    ),
    "photo": ModuleTypeSpec(
        type_name="photo",
        schema=PhotoModuleContent,
        extract_media_ids=_extract_photo_media,
    ),
    "gallery": ModuleTypeSpec(
        type_name="gallery",
        schema=GalleryModuleContent,
        extract_media_ids=_extract_gallery_media,
    ),
    "map": ModuleTypeSpec(
        type_name="map",
        schema=MapModuleContent,
        extract_media_ids=_extract_map_media,
    ),
}


def validate_module_content(module_type: str, raw_content: dict[str, Any]) -> dict[str, Any]:
    spec = MODULE_REGISTRY.get(module_type)
    if spec is None:
        supported = ", ".join(sorted(MODULE_REGISTRY.keys()))
        raise ValueError(f"Tipo de módulo '{module_type}' no soportado. Válidos: {supported}.")
    validated = spec.schema.model_validate(raw_content)
    return validated.model_dump()


def extract_media_ids_from_module(module_type: str, content: dict[str, Any]) -> set[str]:
    spec = MODULE_REGISTRY.get(module_type)
    if spec is None:
        return set()
    return spec.extract_media_ids(content)
