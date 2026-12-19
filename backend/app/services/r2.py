from __future__ import annotations

from typing import Any

import boto3
from botocore.config import Config

from app.core.config import Settings, get_settings

IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable"


class R2Service:
    """Cliente S3-compatible para Cloudflare R2 con prefijos aislados por entorno."""

    def __init__(self, settings: Settings | None = None, client: Any | None = None) -> None:
        self.settings = settings or get_settings()
        self._client = client

    @property
    def client(self) -> Any:
        if self._client is None:
            if not self.settings.r2_configured:
                raise RuntimeError("Cloudflare R2 no está configurado en las variables de entorno.")
            self._client = boto3.client(
                "s3",
                endpoint_url=self.settings.r2_endpoint_url,
                aws_access_key_id=self.settings.r2_access_key_id,
                aws_secret_access_key=self.settings.r2_secret_access_key,
                region_name="auto",
                config=Config(
                    signature_version="s3v4",
                    request_checksum_calculation="when_required",
                    response_checksum_validation="when_required",
                ),
            )
        return self._client

    def build_variant_key(
        self, user_id: str, asset_id: str, variant: str, ext: str = "webp"
    ) -> str:
        prefix = self.settings.effective_r2_prefix
        return f"{prefix}/variants/{user_id}/{asset_id}/{variant}.{ext}"

    def build_public_url(self, key: str) -> str:
        base = self.settings.r2_public_base_url.rstrip("/")
        clean_key = key.lstrip("/")
        return f"{base}/{clean_key}"

    def generate_presigned_put_url(
        self,
        key: str,
        *,
        content_length: int,
        content_type: str = "image/webp",
        cache_control: str = IMMUTABLE_CACHE_CONTROL,
        expires_in: int = 300,
    ) -> str:
        if content_length <= 0:
            raise ValueError("content_length debe ser mayor que 0")
        return self.client.generate_presigned_url(
            ClientMethod="put_object",
            Params={
                "Bucket": self.settings.r2_bucket_name,
                "Key": key,
                "ContentType": content_type,
                "ContentLength": content_length,
                "CacheControl": cache_control,
            },
            ExpiresIn=expires_in,
        )

    def delete_objects(self, keys: list[str]) -> None:
        clean_keys = [k for k in keys if k]
        if not clean_keys:
            return
        self.client.delete_objects(
            Bucket=self.settings.r2_bucket_name,
            Delete={"Objects": [{"Key": k} for k in clean_keys], "Quiet": True},
        )

    def configure_cors(self, allowed_origins: list[str] | None = None) -> dict[str, Any]:
        origins = allowed_origins or self.settings.allowed_cors_origins
        cors_config = {
            "CORSRules": [
                {
                    "ID": "storybook-browser-uploads",
                    "AllowedOrigins": origins,
                    "AllowedMethods": ["GET", "PUT", "HEAD"],
                    "AllowedHeaders": ["Content-Type", "Cache-Control"],
                    "ExposeHeaders": ["ETag"],
                    "MaxAgeSeconds": 86400,
                }
            ]
        }
        self.client.put_bucket_cors(
            Bucket=self.settings.r2_bucket_name,
            CORSConfiguration=cors_config,
        )
        return cors_config

    def get_cors(self) -> dict[str, Any]:
        return self.client.get_bucket_cors(Bucket=self.settings.r2_bucket_name)
