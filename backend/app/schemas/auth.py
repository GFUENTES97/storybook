from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    display_name: str
    role: Literal["admin", "user"]
    storage_quota_bytes: int
    storage_used_bytes: int
    is_active: bool
    created_at: datetime


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class RegisterRequest(BaseModel):
    code: str = Field(min_length=6, max_length=64)
    email: EmailStr
    display_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=256)


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=16, max_length=128)
    new_password: str = Field(min_length=8, max_length=256)


class InvitationPublicOut(BaseModel):
    valid: bool
    reason: str | None = None
    default_quota_bytes: int | None = None
    expires_at: datetime | None = None


class InvitationCreateRequest(BaseModel):
    default_quota_mb: int = Field(default=1024, ge=50, le=102400)
    expires_in_days: int = Field(default=7, ge=1, le=90)
    note: str | None = Field(default=None, max_length=200)


class InvitationOut(BaseModel):
    id: str
    code: str
    note: str | None
    default_quota_bytes: int
    status: Literal["active", "used", "revoked", "expired"]
    invite_path: str
    used_by_email: str | None = None
    expires_at: datetime
    used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class AdminUserUpdateRequest(BaseModel):
    storage_quota_bytes: int | None = Field(default=None, ge=50 * 1024 * 1024)
    is_active: bool | None = None


class PasswordResetLinkOut(BaseModel):
    user_id: str
    user_email: str
    reset_path: str
    expires_at: datetime
