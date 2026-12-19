"""Prueba de humo real contra Cloudflare R2: presigned PUT -> GET público -> DELETE."""

from __future__ import annotations

import uuid

import httpx

from app.core.config import get_settings
from app.services.r2 import IMMUTABLE_CACHE_CONTROL, R2Service


def main() -> None:
    settings = get_settings()
    service = R2Service(settings)
    payload = f"storybook-r2-smoke-{uuid.uuid4()}".encode()
    key = f"{settings.effective_r2_prefix}/smoke/{uuid.uuid4()}.txt"

    try:
        put_url = service.generate_presigned_put_url(
            key,
            content_length=len(payload),
            content_type="text/plain; charset=utf-8",
            cache_control=IMMUTABLE_CACHE_CONTROL,
            expires_in=120,
        )
        print(f"1. Subiendo objeto de prueba vía URL prefirmada: {key}")
        put_resp = httpx.put(
            put_url,
            content=payload,
            headers={
                "Content-Type": "text/plain; charset=utf-8",
                "Cache-Control": IMMUTABLE_CACHE_CONTROL,
            },
            timeout=20.0,
        )
        put_resp.raise_for_status()
        print(f"   PUT OK (HTTP {put_resp.status_code})")

        public_url = service.build_public_url(key)
        print(f"2. Leyendo vía URL pública R2: {public_url}")
        get_resp = httpx.get(public_url, timeout=20.0)
        get_resp.raise_for_status()
        assert get_resp.content == payload, "El contenido leído no coincide con el subido."
        print(f"   GET público OK (HTTP {get_resp.status_code}, {len(get_resp.content)} bytes)")
    finally:
        print("3. Eliminando objeto de prueba de R2...")
        service.delete_objects([key])
        print("   DELETE OK — prueba de humo completada limpiamente.")


if __name__ == "__main__":
    main()
