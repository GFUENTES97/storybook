from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_DB_PATH = REPO_ROOT / "data" / "storybook.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "storybook"
    app_env: Literal["local", "pre", "prod"] = "local"
    app_version: str = "0.1.0"
    app_domain: str = "storybook.82-223-165-15.sslip.io"
    pre_app_domain: str = "storybook-pre.82-223-165-15.sslip.io"

    database_url: str = Field(default_factory=lambda: f"sqlite:///{DEFAULT_DB_PATH}")
    frontend_dist_dir: str = ""

    # Auth & Quotas
    session_cookie_name: str = "storybook_session"
    session_ttl_days: int = 30
    default_user_quota_bytes: int = 1_073_741_824  # 1 GB

    # Cloudflare R2
    r2_account_id: str = ""
    r2_bucket_name: str = "storybook-storage"
    r2_region: str = "WEUR"
    r2_endpoint_url: str = ""
    r2_public_base_url: str = ""
    r2_key_prefix: str = "prod"
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""
    r2_backup_bucket_name: str = "storybook-storage"
    backup_encryption_key: str = ""

    @property
    def r2_configured(self) -> bool:
        return bool(
            self.r2_endpoint_url
            and self.r2_bucket_name
            and self.r2_access_key_id
            and self.r2_secret_access_key
            and self.r2_public_base_url
        )

    @property
    def effective_r2_prefix(self) -> str:
        prefix = self.r2_key_prefix.strip("/")
        return prefix or self.app_env

    @property
    def cookie_secure(self) -> bool:
        return self.app_env in ("pre", "prod")

    @property
    def public_app_origin(self) -> str:
        if self.app_env == "local":
            return "http://localhost:5173"
        domain = self.pre_app_domain if self.app_env == "pre" else self.app_domain
        cleaned = domain.strip().removeprefix("https://").removeprefix("http://").rstrip("/")
        return f"https://{cleaned}"

    @property
    def allowed_cors_origins(self) -> list[str]:
        origins = [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ]
        for domain in (self.pre_app_domain, self.app_domain):
            cleaned = domain.strip().removeprefix("https://").removeprefix("http://").rstrip("/")
            if cleaned and not cleaned.startswith("localhost"):
                origin = f"https://{cleaned}"
                if origin not in origins:
                    origins.append(origin)
        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
