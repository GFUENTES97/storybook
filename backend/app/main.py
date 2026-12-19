from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.admin import router as admin_router
from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.media import router as media_router
from app.api.share import router as share_router
from app.api.storybooks import router as storybooks_router
from app.core.config import Settings, get_settings
from app.core.security import verify_csrf_origin


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    app = FastAPI(
        title="Storybook API",
        version=cfg.app_version,
        docs_url="/api/docs" if cfg.app_env != "prod" else None,
        redoc_url=None,
        dependencies=[Depends(verify_csrf_origin)],
    )

    app.include_router(health_router, prefix="/api")
    app.include_router(auth_router, prefix="/api")
    app.include_router(admin_router, prefix="/api")
    app.include_router(media_router, prefix="/api")
    app.include_router(storybooks_router, prefix="/api")
    app.include_router(share_router, prefix="/api")

    dist_dir = Path(cfg.frontend_dist_dir) if cfg.frontend_dist_dir else None
    if dist_dir and dist_dir.is_dir():
        assets_dir = dist_dir / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

        index_html = dist_dir / "index.html"

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_spa(full_path: str) -> FileResponse:
            if full_path.startswith("api/"):
                raise HTTPException(status_code=404, detail="Endpoint no encontrado")
            candidate = (dist_dir / full_path).resolve()
            if full_path and candidate.is_file() and dist_dir.resolve() in candidate.parents:
                return FileResponse(candidate)
            return FileResponse(index_html)

    return app


app = create_app()
