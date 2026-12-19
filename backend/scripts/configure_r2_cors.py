"""Configura la política CORS del bucket Cloudflare R2 para local, pre y prod."""

from __future__ import annotations

import json

from app.core.config import get_settings
from app.services.r2 import R2Service


def main() -> None:
    settings = get_settings()
    service = R2Service(settings)
    origins = settings.allowed_cors_origins

    print(f"Aplicando CORS al bucket '{settings.r2_bucket_name}' para orígenes: {origins}")
    service.configure_cors(origins)
    applied = service.get_cors()
    print("CORS verificado en R2:")
    print(json.dumps(applied.get("CORSRules", []), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
