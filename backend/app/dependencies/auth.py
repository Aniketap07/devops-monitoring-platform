from fastapi import Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from typing import Optional, Callable
import jwt

from app.database import get_db
from app.models.user import User, PERMISSION_HIERARCHY
from app.services.auth_service import decode_token

security = HTTPBearer(auto_error=False)

def get_current_user(
    request: Request,
    auth_header: Optional[HTTPAuthorizationCredentials] = Depends(security),
    db: Session = Depends(get_db)
) -> User:
    """
    Retrieves the current authenticated user from either:
    1. Bearer token in 'Authorization' header
    2. 'devopshub_access_token' cookie
    """
    token = None
    if auth_header and auth_header.credentials:
        token = auth_header.credentials
    elif "devopshub_access_token" in request.cookies:
        token = request.cookies.get("devopshub_access_token")

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token type",
                headers={"WWW-Authenticate": "Bearer"},
            )
        user_id = int(payload.get("sub"))
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please log in again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account has been deactivated. Please contact an administrator.",
        )

    if user.is_locked():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is temporarily locked. Please try again later.",
        )

    return user

def get_current_admin(
    current_user: User = Depends(get_current_user)
) -> User:
    """
    Restricts access strictly to administrators.
    """
    if current_user.role != "admin" and not current_user.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrative privileges required for this operation.",
        )
    return current_user

def require_permission(module: str, required_level: str = "read_only") -> Callable:
    """
    Reusable FastAPI dependency generator for module-level RBAC checks.
    Example: Depends(require_permission("servers", "read_write"))
    """
    def permission_checker(current_user: User = Depends(get_current_user)) -> User:
        # Administrators have full platform access
        if current_user.role == "admin" or current_user.is_admin:
            return current_user

        if not current_user.can_access(module, required_level):
            user_level = current_user.get_permission_level(module)
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Module '{module}' requires '{required_level}' permission (you have '{user_level}').",
            )
        return current_user

    return permission_checker
