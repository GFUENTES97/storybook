from __future__ import annotations

from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import generate_token, hash_token, require_admin
from app.models.auth import Invitation, PasswordResetToken, User, ensure_utc, utcnow
from app.schemas.auth import (
    AdminUserUpdateRequest,
    InvitationCreateRequest,
    InvitationOut,
    PasswordResetLinkOut,
    UserOut,
)

router = APIRouter(prefix="/admin", tags=["admin"])


def _invitation_status(inv: Invitation) -> Literal["active", "used", "revoked", "expired"]:
    if inv.used_at is not None:
        return "used"
    if inv.revoked_at is not None:
        return "revoked"
    if ensure_utc(inv.expires_at) <= utcnow():
        return "expired"
    return "active"


def _serialize_invitation(inv: Invitation, emails_by_id: dict[str, str]) -> InvitationOut:
    return InvitationOut(
        id=inv.id,
        code=inv.code,
        note=inv.note,
        default_quota_bytes=inv.default_quota_bytes,
        status=_invitation_status(inv),
        invite_path=f"/registro?code={inv.code}",
        used_by_email=emails_by_id.get(inv.used_by) if inv.used_by else None,
        expires_at=ensure_utc(inv.expires_at),
        used_at=ensure_utc(inv.used_at) if inv.used_at else None,
        revoked_at=ensure_utc(inv.revoked_at) if inv.revoked_at else None,
        created_at=ensure_utc(inv.created_at),
    )


@router.get("/invitations", response_model=list[InvitationOut])
def list_invitations(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[InvitationOut]:
    invitations = list(db.scalars(select(Invitation).order_by(Invitation.created_at.desc())))
    used_ids = {inv.used_by for inv in invitations if inv.used_by}
    emails_by_id: dict[str, str] = {}
    if used_ids:
        for u in db.scalars(select(User).where(User.id.in_(used_ids))):
            emails_by_id[u.id] = u.email
    return [_serialize_invitation(inv, emails_by_id) for inv in invitations]


@router.post("/invitations", response_model=InvitationOut, status_code=status.HTTP_201_CREATED)
def create_invitation(
    payload: InvitationCreateRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> InvitationOut:
    inv = Invitation(
        code=generate_token(18),
        created_by=admin.id,
        note=payload.note.strip() if payload.note else None,
        default_quota_bytes=payload.default_quota_mb * 1024 * 1024,
        expires_at=utcnow() + timedelta(days=payload.expires_in_days),
    )
    db.add(inv)
    db.commit()
    db.refresh(inv)
    return _serialize_invitation(inv, {})


@router.delete("/invitations/{invitation_id}", response_model=InvitationOut)
def revoke_invitation(
    invitation_id: str,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> InvitationOut:
    inv = db.get(Invitation, invitation_id)
    if inv is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invitación no encontrada.",
        )
    if inv.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede revocar una invitación ya utilizada.",
        )
    inv.revoked_at = utcnow()
    db.commit()
    db.refresh(inv)
    return _serialize_invitation(inv, {})


@router.get("/users", response_model=list[UserOut])
def list_users(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at.desc())))


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: str,
    payload: AdminUserUpdateRequest,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")
    if payload.is_active is False and user.id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No puedes desactivar tu propia cuenta de administrador.",
        )
    if payload.storage_quota_bytes is not None:
        user.storage_quota_bytes = payload.storage_quota_bytes
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return user


@router.post(
    "/users/{user_id}/reset-password-link",
    response_model=PasswordResetLinkOut,
    status_code=status.HTTP_201_CREATED,
)
def create_password_reset_link(
    user_id: str,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[Session, Depends(get_db)],
) -> PasswordResetLinkOut:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Usuario no encontrado.")

    raw_token = generate_token(32)
    expires_at = utcnow() + timedelta(hours=24)
    token_row = PasswordResetToken(
        token_hash=hash_token(raw_token),
        user_id=user.id,
        created_by=admin.id,
        expires_at=expires_at,
    )
    db.add(token_row)
    db.commit()

    return PasswordResetLinkOut(
        user_id=user.id,
        user_email=user.email,
        reset_path=f"/restablecer-contrasena?token={raw_token}",
        expires_at=expires_at,
    )
