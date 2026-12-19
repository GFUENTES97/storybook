from typing import Any

import pytest

from app.core.config import Settings
from app.services.r2 import IMMUTABLE_CACHE_CONTROL, R2Service


class FakeS3Client:
    def __init__(self) -> None:
        self.presigned_calls: list[dict[str, Any]] = []
        self.deleted_batches: list[dict[str, Any]] = []
        self.cors_config: dict[str, Any] | None = None

    def generate_presigned_url(
        self, *, ClientMethod: str, Params: dict[str, Any], ExpiresIn: int
    ) -> str:
        self.presigned_calls.append(
            {"method": ClientMethod, "params": Params, "expires_in": ExpiresIn}
        )
        return f"https://signed.example/{Params['Key']}"

    def delete_objects(self, *, Bucket: str, Delete: dict[str, Any]) -> dict[str, Any]:
        self.deleted_batches.append({"bucket": Bucket, "delete": Delete})
        return {"Deleted": Delete["Objects"]}

    def put_bucket_cors(self, *, Bucket: str, CORSConfiguration: dict[str, Any]) -> None:
        self.cors_config = {"bucket": Bucket, "config": CORSConfiguration}


def _make_settings(prefix: str = "pre") -> Settings:
    return Settings(
        app_env="pre",
        r2_bucket_name="storybook-storage",
        r2_endpoint_url="https://example.eu.r2.cloudflarestorage.com",
        r2_public_base_url="https://pub-test.r2.dev/",
        r2_key_prefix=prefix,
        r2_access_key_id="test-key",
        r2_secret_access_key="test-secret",
    )


def test_r2_key_prefix_and_public_url() -> None:
    service = R2Service(settings=_make_settings("pre"), client=FakeS3Client())
    key = service.build_variant_key("user-1", "asset-9", "thumb")
    assert key == "pre/variants/user-1/asset-9/thumb.webp"
    assert service.build_public_url(key) == "https://pub-test.r2.dev/pre/variants/user-1/asset-9/thumb.webp"


def test_r2_presigned_put_and_cors() -> None:
    fake = FakeS3Client()
    settings = _make_settings("prod")
    service = R2Service(settings=settings, client=fake)

    url = service.generate_presigned_put_url("prod/variants/u/a/display.webp", content_length=12345)
    assert url == "https://signed.example/prod/variants/u/a/display.webp"
    assert fake.presigned_calls[0]["params"]["ContentLength"] == 12345
    assert fake.presigned_calls[0]["params"]["CacheControl"] == IMMUTABLE_CACHE_CONTROL

    with pytest.raises(ValueError):
        service.generate_presigned_put_url("prod/variants/u/a/display.webp", content_length=0)

    cors = service.configure_cors()
    assert fake.cors_config is not None
    origins = cors["CORSRules"][0]["AllowedOrigins"]
    assert "http://localhost:5173" in origins
    assert "https://storybook-pre.82-223-165-15.sslip.io" in origins
    assert "https://storybook.82-223-165-15.sslip.io" in origins
