from fastapi import APIRouter, Depends, HTTPException, status, Request, Response
from sqlalchemy.orm import Session
from typing import List, Dict, Any, Optional
from datetime import datetime, timezone

from app.database import get_db
from app.config import settings
from app.models.user import User, UserSession, UserPermission
from app.models.audit_log import AuditLog
from app.schemas.auth import (
    LoginRequest, TokenResponse, RefreshRequest,
    ForgotPasswordRequest, ResetPasswordRequest, ChangePasswordRequest, SessionResponse
)
from app.schemas.user import UserResponse, UserPermissionResponse
from app.services.auth_service import (
    authenticate_user, create_user_session, refresh_user_session,
    revoke_session, create_password_reset_token, reset_user_password,
    hash_password, verify_password, log_audit_event
)
from app.dependencies.auth import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication"])

def format_user_response(user: User) -> Dict[str, Any]:
    permissions_list = []
    for p in user.permissions:
        permissions_list.append({
            "module": p.module,
            "access_level": p.access_level,
            "allowed_resource_ids": p.get_resource_ids()
        })

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "is_active": user.is_active,
        "is_admin": user.is_admin or user.role == "admin",
        "failed_login_attempts": user.failed_login_attempts or 0,
        "is_locked": user.is_locked(),
        "locked_until": user.locked_until,
        "mfa_enabled": user.mfa_enabled or False,
        "expires_at": user.expires_at,
        "last_login_at": user.last_login_at,
        "last_login_ip": user.last_login_ip,
        "created_at": user.created_at,
        "permissions": permissions_list
    }

@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    client_ip = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "unknown")

    user, error_msg = authenticate_user(
        db=db,
        username_or_email=payload.username_or_email.strip(),
        password=payload.password,
        client_ip=client_ip,
        user_agent=user_agent
    )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=error_msg or "Invalid credentials"
        )

    # Create session and tokens
    access_token, refresh_token, session = create_user_session(
        db=db,
        user_id=user.id,
        ip_address=client_ip,
        user_agent=user_agent
    )

    # Set secure HttpOnly cookies
    response.set_cookie(
        key="devopshub_access_token",
        value=access_token,
        httponly=True,
        samesite="lax",
        secure=False, # True in HTTPS production
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    )
    response.set_cookie(
        key="devopshub_refresh_token",
        value=refresh_token,
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    )

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": format_user_response(user)
    }

@router.post("/refresh", response_model=Dict[str, Any])
def refresh_token_endpoint(
    request: Request,
    response: Response,
    payload: Optional[RefreshRequest] = None,
    db: Session = Depends(get_db)
):
    token = None
    if payload and payload.refresh_token:
        token = payload.refresh_token
    elif "devopshub_refresh_token" in request.cookies:
        token = request.cookies.get("devopshub_refresh_token")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing"
        )

    client_ip = request.client.host if request.client else "unknown"
    user_agent = request.headers.get("user-agent", "unknown")

    new_access_token, new_refresh_token, user = refresh_user_session(
        db=db,
        refresh_token=token,
        ip_address=client_ip,
        user_agent=user_agent
    )

    if not new_access_token or not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please log in again."
        )

    response.set_cookie(
        key="devopshub_access_token",
        value=new_access_token,
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    )
    response.set_cookie(
        key="devopshub_refresh_token",
        value=new_refresh_token,
        httponly=True,
        samesite="lax",
        secure=False,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    )

    return {
        "access_token": new_access_token,
        "refresh_token": new_refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": format_user_response(user)
    }

@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    client_ip = request.client.host if request.client else "unknown"

    # Revoke sessions matching user
    token = request.cookies.get("devopshub_refresh_token")
    if token:
        from app.services.auth_service import hash_refresh_token
        h = hash_refresh_token(token)
        db.query(UserSession).filter(UserSession.refresh_token_hash == h).update({"is_revoked": True})
        db.commit()

    # Clear cookies
    response.delete_cookie("devopshub_access_token")
    response.delete_cookie("devopshub_refresh_token")

    log_audit_event(
        db, action="AUTH_LOGOUT", resource_type="auth",
        user_id=current_user.id, username=current_user.username,
        details=f"User {current_user.username} logged out",
        status="success", client_ip=client_ip
    )

    return {"message": "Successfully logged out"}

@router.get("/me", response_model=UserResponse)
def get_current_user_profile(
    current_user: User = Depends(get_current_user)
):
    return format_user_response(current_user)

@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    client_ip = request.client.host if request.client else "unknown"

    if not verify_password(payload.current_password, current_user.hashed_password):
        log_audit_event(
            db, action="AUTH_CHANGE_PASSWORD_FAILED", resource_type="auth",
            user_id=current_user.id, username=current_user.username,
            details="Password change failed: Incorrect current password",
            status="failed", client_ip=client_ip
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect current password"
        )

    if len(payload.new_password) < 6:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 6 characters"
        )

    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()

    log_audit_event(
        db, action="AUTH_CHANGE_PASSWORD_SUCCESS", resource_type="auth",
        user_id=current_user.id, username=current_user.username,
        details="User successfully changed password",
        status="success", client_ip=client_ip
    )
    return {"message": "Password changed successfully"}

@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db)
):
    client_ip = request.client.host if request.client else "unknown"
    user = db.query(User).filter(
        (User.email == payload.email_or_username) | (User.username == payload.email_or_username)
    ).first()

    if user and user.is_active:
        token = create_password_reset_token(db, user)
        log_audit_event(
            db, action="AUTH_FORGOT_PASSWORD_REQUEST", resource_type="auth",
            user_id=user.id, username=user.username,
            details=f"Password reset token requested for {user.username}",
            status="success", client_ip=client_ip
        )
        # In a real environment, send email. For demo/in-app recovery, return the token safely or confirm
        return {
            "message": "Password reset instructions generated.",
            "reset_token": token # Included for administrative/testing convenience
        }

    return {"message": "If the account exists, password reset instructions have been generated."}

@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db)
):
    success, msg = reset_user_password(db, payload.token, payload.new_password)
    if not success:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)
    return {"message": msg}

@router.get("/sessions", response_model=List[SessionResponse])
def get_user_sessions(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    current_refresh = request.cookies.get("devopshub_refresh_token")
    current_hash = ""
    if current_refresh:
        from app.services.auth_service import hash_refresh_token
        current_hash = hash_refresh_token(current_refresh)

    sessions = db.query(UserSession).filter(
        UserSession.user_id == current_user.id,
        UserSession.is_revoked == False
    ).order_by(UserSession.last_activity_at.desc()).all()

    result = []
    for s in sessions:
        result.append({
            "session_id": s.session_id,
            "ip_address": s.ip_address,
            "user_agent": s.user_agent,
            "created_at": s.created_at,
            "last_activity_at": s.last_activity_at,
            "expires_at": s.expires_at,
            "is_current": s.refresh_token_hash == current_hash
        })
    return result

@router.delete("/sessions/{session_id}")
def revoke_user_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    success = revoke_session(db, session_id, user_id=current_user.id)
    if not success:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"message": "Session revoked"}
