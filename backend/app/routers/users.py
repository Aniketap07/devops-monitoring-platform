from fastapi import APIRouter, Depends, HTTPException, status, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
import json

from app.database import get_db
from app.models.user import User, UserPermission, UserSession, ALL_MODULES, PERMISSION_LEVELS
from app.models.audit_log import AuditLog
from app.schemas.user import (
    UserResponse, UserCreate, UserUpdate, UserStatusUpdate,
    AdminPasswordReset, UserPermissionsUpdate, UserStatsResponse, PermissionItem
)
from app.dependencies.auth import get_current_admin, get_current_user
from app.services.auth_service import hash_password, assign_default_permissions, log_audit_event
from app.routers.auth import format_user_response

router = APIRouter(prefix="/users", tags=["User Management"])

@router.get("/stats", response_model=UserStatsResponse)
def get_user_stats(
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    total = db.query(User).count()
    active = db.query(User).filter(User.is_active == True).count()
    disabled = db.query(User).filter(User.is_active == False).count()
    admins = db.query(User).filter(or_(User.role == "admin", User.is_admin == True)).count()
    standards = total - admins

    # Logins within last 24h
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    recent_logins = db.query(User).filter(User.last_login_at >= cutoff).count()

    # Currently locked
    now = datetime.now(timezone.utc)
    locked = db.query(User).filter(User.locked_until > now).count()

    return {
        "total_users": total,
        "active_users": active,
        "disabled_users": disabled,
        "admin_users": admins,
        "standard_users": standards,
        "recent_logins_count": recent_logins,
        "locked_users_count": locked
    }

@router.get("", response_model=Dict[str, Any])
def list_users(
    search: Optional[str] = Query(None, description="Search by username, email or full name"),
    role: Optional[str] = Query(None, description="Filter by role: admin or user"),
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status: active, disabled, locked"),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    query = db.query(User)

    if search:
        search_pattern = f"%{search}%"
        query = query.filter(
            or_(
                User.username.ilike(search_pattern),
                User.email.ilike(search_pattern),
                User.full_name.ilike(search_pattern)
            )
        )

    if role:
        if role == "admin":
            query = query.filter(or_(User.role == "admin", User.is_admin == True))
        else:
            query = query.filter(User.role == "user", User.is_admin == False)

    if status_filter == "active":
        query = query.filter(User.is_active == True)
    elif status_filter == "disabled":
        query = query.filter(User.is_active == False)
    elif status_filter == "locked":
        query = query.filter(User.locked_until > datetime.now(timezone.utc))

    total = query.count()
    users = query.order_by(desc(User.created_at)).offset(skip).limit(limit).all()

    return {
        "total": total,
        "skip": skip,
        "limit": limit,
        "users": [format_user_response(u) for u in users]
    }

@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    # Check uniqueness
    if db.query(User).filter(User.username == payload.username).first():
        raise HTTPException(status_code=400, detail="Username already registered")
    if db.query(User).filter(User.email == payload.email).first():
        raise HTTPException(status_code=400, detail="Email already registered")

    new_user = User(
        username=payload.username.strip(),
        email=payload.email.strip().lower(),
        full_name=payload.full_name.strip() if payload.full_name else None,
        hashed_password=hash_password(payload.password),
        role=payload.role,
        is_active=payload.is_active,
        is_admin=payload.role == "admin",
        expires_at=payload.expires_at
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Assign permissions
    if payload.permissions:
        for p in payload.permissions:
            if p.module in ALL_MODULES and p.access_level in PERMISSION_LEVELS:
                res_str = json.dumps(p.allowed_resource_ids) if p.allowed_resource_ids else None
                up = UserPermission(
                    user_id=new_user.id,
                    module=p.module,
                    access_level=p.access_level,
                    allowed_resource_ids=res_str
                )
                db.add(up)
        db.commit()
    else:
        assign_default_permissions(db, new_user.id)

    db.refresh(new_user)

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="USER_CREATE", resource_type="user",
        resource_id=str(new_user.id),
        details=f"Admin {admin.username} created user '{new_user.username}' with role '{new_user.role}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )

    return format_user_response(new_user)

@router.get("/{user_id}", response_model=UserResponse)
def get_user_detail(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return format_user_response(user)

@router.put("/{user_id}", response_model=UserResponse)
def update_user(
    user_id: int,
    payload: UserUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Prevent admin from removing their own admin status
    if user.id == admin.id and payload.role and payload.role != "admin":
        raise HTTPException(status_code=400, detail="Cannot downgrade your own administrative account")

    if payload.email and payload.email != user.email:
        if db.query(User).filter(User.email == payload.email, User.id != user.id).first():
            raise HTTPException(status_code=400, detail="Email is already used by another account")
        user.email = payload.email.lower()

    if payload.full_name is not None:
        user.full_name = payload.full_name

    if payload.role:
        user.role = payload.role
        user.is_admin = payload.role == "admin"

    if payload.is_active is not None:
        if user.id == admin.id and not payload.is_active:
            raise HTTPException(status_code=400, detail="Cannot deactivate your own administrative account")
        user.is_active = payload.is_active

    if payload.expires_at is not None:
        user.expires_at = payload.expires_at

    if payload.password:
        user.hashed_password = hash_password(payload.password)
        user.failed_login_attempts = 0
        user.locked_until = None

    db.commit()
    db.refresh(user)

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="USER_UPDATE", resource_type="user",
        resource_id=str(user.id),
        details=f"Admin {admin.username} updated user '{user.username}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )

    return format_user_response(user)

@router.patch("/{user_id}/status")
def toggle_user_status(
    user_id: int,
    payload: UserStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.id == admin.id and not payload.is_active:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own account")

    user.is_active = payload.is_active
    if not user.is_active:
        # Revoke user sessions
        db.query(UserSession).filter(UserSession.user_id == user.id).update({"is_revoked": True})

    db.commit()

    client_ip = request.client.host if request.client else "unknown"
    action_name = "USER_ACTIVATE" if payload.is_active else "USER_DEACTIVATE"
    log_audit_event(
        db, action=action_name, resource_type="user",
        resource_id=str(user.id),
        details=f"Admin {admin.username} set user '{user.username}' status to {payload.is_active}",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )

    return {"message": f"User status updated to {'active' if payload.is_active else 'disabled'}"}

@router.post("/{user_id}/unlock")
def unlock_user_account(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="USER_UNLOCK", resource_type="user",
        resource_id=str(user.id),
        details=f"Admin {admin.username} unlocked user '{user.username}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )
    return {"message": "Account unlocked successfully"}

@router.post("/{user_id}/reset-password")
def admin_reset_password(
    user_id: int,
    payload: AdminPasswordReset,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.hashed_password = hash_password(payload.new_password)
    user.failed_login_attempts = 0
    user.locked_until = None
    # Revoke all existing sessions
    db.query(UserSession).filter(UserSession.user_id == user.id).update({"is_revoked": True})
    db.commit()

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="USER_RESET_PASSWORD", resource_type="user",
        resource_id=str(user.id),
        details=f"Admin {admin.username} reset password for user '{user.username}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )
    return {"message": "Password successfully reset"}

@router.delete("/{user_id}")
def delete_user(
    user_id: int,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own administrative account")

    username = user.username
    db.delete(user)
    db.commit()

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="USER_DELETE", resource_type="user",
        resource_id=str(user_id),
        details=f"Admin {admin.username} deleted user '{username}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )
    return {"message": f"User '{username}' deleted successfully"}

# Granular Permissions Endpoints
@router.get("/{user_id}/permissions", response_model=List[Dict[str, Any]])
def get_user_permissions(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    result = []
    # Build complete list for all 16 modules
    existing_map = {p.module: p for p in user.permissions}
    for mod in ALL_MODULES:
        if mod in existing_map:
            p = existing_map[mod]
            result.append({
                "module": mod,
                "access_level": p.access_level,
                "allowed_resource_ids": p.get_resource_ids()
            })
        else:
            result.append({
                "module": mod,
                "access_level": "read_only" if user.role == "user" and mod in ["overview", "servers", "docker"] else "no_access",
                "allowed_resource_ids": []
            })
    return result

@router.put("/{user_id}/permissions")
def update_user_permissions(
    user_id: int,
    payload: UserPermissionsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin)
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Clear existing permissions
    db.query(UserPermission).filter(UserPermission.user_id == user.id).delete()

    for item in payload.permissions:
        if item.module in ALL_MODULES and item.access_level in PERMISSION_LEVELS:
            res_str = json.dumps(item.allowed_resource_ids) if item.allowed_resource_ids else None
            up = UserPermission(
                user_id=user.id,
                module=item.module,
                access_level=item.access_level,
                allowed_resource_ids=res_str
            )
            db.add(up)

    db.commit()

    client_ip = request.client.host if request.client else "unknown"
    log_audit_event(
        db, action="PERMISSIONS_UPDATE", resource_type="user",
        resource_id=str(user.id),
        details=f"Admin {admin.username} updated granular permissions for user '{user.username}'",
        status="success", user_id=admin.id, username=admin.username, client_ip=client_ip
    )

    return {"message": "Permissions updated successfully"}
