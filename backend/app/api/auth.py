from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.database import get_db
from app.core.security import (
    clear_session_cookie,
    create_user_session,
    get_current_user,
    hash_password,
    hash_token,
    set_session_cookie,
    verify_password,
)
from app.models.auth import Invitation, PasswordResetToken, User, UserSession, ensure_utc, utcnow
from app.schemas.auth import (
    InvitationPublicOut,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _evaluate_invitation(inv: Invitation | None) -> tuple[bool, str | None]:
    if inv is None:
        return False, "El código de invitación no existe."
    if inv.revoked_at is not None:
        return False, "Esta invitación ha sido revocada."
    if inv.used_at is not None:
        return False, "Esta invitación ya fue utilizada."
    if ensure_utc(inv.expires_at) <= utcnow():
        return False, "Esta invitación ha caducado."
    return True, None


@router.get("/me", response_model=UserOut)
def me(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user


@router.post("/login", response_model=UserOut)
def login(
    payload: LoginRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> User:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Correo o contraseña incorrectos.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Tu cuenta está desactivada. Contacta con el administrador.",
        )

    raw_token, _ = create_user_session(db, user, settings)
    set_session_cookie(response, raw_token, settings)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Response:
    raw_token = request.cookies.get(settings.session_cookie_name)
    if raw_token:
        session = db.get(UserSession, hash_token(raw_token))
        if session is not None:
            db.delete(session)
            db.commit()
    clear_session_cookie(response, settings)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response


@router.get("/invitations/{code}", response_model=InvitationPublicOut)
def check_invitation(
    code: str,
    db: Annotated[Session, Depends(get_db)],
) -> InvitationPublicOut:
    inv = db.scalar(select(Invitation).where(Invitation.code == code.strip()))
    valid, reason = _evaluate_invitation(inv)
    if not valid or inv is None:
        return InvitationPublicOut(valid=False, reason=reason)
    return InvitationPublicOut(
        valid=True,
        default_quota_bytes=inv.default_quota_bytes,
        expires_at=ensure_utc(inv.expires_at),
    )


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> User:
    inv = db.scalar(select(Invitation).where(Invitation.code == payload.code.strip()))
    valid, reason = _evaluate_invitation(inv)
    if not valid or inv is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=reason or "Código de invitación inválido.",
        )

    email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya existe una cuenta registrada con ese correo.",
        )

    user = User(
        email=email,
        display_name=payload.display_name.strip(),
        password_hash=hash_password(payload.password),
        role="user",
        storage_quota_bytes=inv.default_quota_bytes,
        storage_used_bytes=0,
        is_active=True,
    )
    db.add(user)
    db.flush()

    inv.used_by = user.id
    inv.used_at = utcnow()
    db.commit()
    db.refresh(user)

    raw_token, _ = create_user_session(db, user, settings)
    set_session_cookie(response, raw_token, settings)
    return user


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Annotated[Session, Depends(get_db)],
) -> dict[str, str]:
    token_row = db.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == hash_token(payload.token.strip())
        )
    )
    if token_row is None or token_row.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El enlace de restablecimiento no es válido o ya fue usado.",
        )
    if ensure_utc(token_row.expires_at) <= utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El enlace de restablecimiento ha caducado. Pide uno nuevo al administrador.",
        )

    user = db.get(User, token_row.user_id)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La cuenta asociada no está activa.",
        )

    user.password_hash = hash_password(payload.new_password)
    token_row.used_at = utcnow()
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
    db.commit()
    return {"detail": "Contraseña actualizada correctamente. Ya puedes iniciar sesión."}
