import bcrypt
import jwt
import hashlib
import secrets
from datetime import datetime, timezone, timedelta
from typing import Optional, Dict, Any, Tuple
from sqlalchemy.orm import Session
import uuid

from app.config import settings
from app.models.user import User, UserSession, UserPermission, ALL_MODULES
from app.models.audit_log import AuditLog

# Password Hashing with bcrypt
def hash_password(password: str) -> str:
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pwd_bytes, salt).decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))
    except Exception:
        return False

# Token helpers
def create_access_token(user_id: int, username: str, role: str, expires_delta: Optional[timedelta] = None) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    payload = {
        "sub": str(user_id),
        "username": username,
        "role": role,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp())
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)

def create_refresh_token(user_id: int, session_id: str, expires_delta: Optional[timedelta] = None) -> Tuple[str, datetime]:
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
        
    payload = {
        "sub": str(user_id),
        "session_id": session_id,
        "type": "refresh",
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp())
    }
    token = jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return token, expire

def decode_token(token: str) -> Dict[str, Any]:
    return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])

def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()

# Audit Log Helper
def log_audit_event(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    details: Optional[str] = None,
    status: str = "success",
    user_id: Optional[int] = None,
    username: Optional[str] = None,
    client_ip: Optional[str] = None
) -> AuditLog:
    entry = AuditLog(
        action=action,
        resource_type=resource_type,
        resource_id=str(resource_id) if resource_id is not None else None,
        details=details,
        status=status,
        user_id=user_id,
        username=username,
        client_ip=client_ip
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry

# User Login and Lockout Management
def authenticate_user(
    db: Session,
    username_or_email: str,
    password: str,
    client_ip: Optional[str] = None,
    user_agent: Optional[str] = None
) -> Tuple[Optional[User], Optional[str]]:
    """
    Authenticates a user. Returns (User, None) on success.
    Returns (None, error_message) on failure.
    """
    user = db.query(User).filter(
        (User.username == username_or_email) | (User.email == username_or_email)
    ).first()

    if not user:
        log_audit_event(
            db, action="AUTH_LOGIN_FAILED", resource_type="auth",
            details=f"Login attempt for non-existent user/email: {username_or_email}",
            status="failed", client_ip=client_ip
        )
        return None, "Invalid credentials"

    # Check active status
    if not user.is_active:
        log_audit_event(
            db, action="AUTH_LOGIN_BLOCKED", resource_type="auth",
            user_id=user.id, username=user.username,
            details="Login blocked: Account is deactivated",
            status="failed", client_ip=client_ip
        )
        return None, "Account has been deactivated. Please contact an administrator."

    # Check expiration date
    if user.expires_at:
        now_utc = datetime.now(timezone.utc)
        exp_dt = user.expires_at.replace(tzinfo=timezone.utc) if user.expires_at.tzinfo is None else user.expires_at
        if now_utc > exp_dt:
            log_audit_event(
                db, action="AUTH_LOGIN_EXPIRED", resource_type="auth",
                user_id=user.id, username=user.username,
                details="Login blocked: Account has expired",
                status="failed", client_ip=client_ip
            )
            return None, "Account has expired. Please contact an administrator."

    # Check lockout
    if user.is_locked():
        mins_left = max(1, int((user.locked_until.replace(tzinfo=timezone.utc) - datetime.now(timezone.utc)).total_seconds() / 60))
        log_audit_event(
            db, action="AUTH_LOGIN_LOCKED", resource_type="auth",
            user_id=user.id, username=user.username,
            details=f"Login attempt while account is locked for {mins_left} more minutes",
            status="failed", client_ip=client_ip
        )
        return None, f"Account is temporarily locked due to multiple failed login attempts. Try again in {mins_left} minutes."

    # Verify password
    if not verify_password(password, user.hashed_password):
        user.failed_login_attempts = (user.failed_login_attempts or 0) + 1
        lockout_msg = ""
        if user.failed_login_attempts >= settings.MAX_FAILED_LOGIN_ATTEMPTS:
            user.locked_until = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCOUNT_LOCKOUT_MINUTES)
            lockout_msg = f" Account locked for {settings.ACCOUNT_LOCKOUT_MINUTES} minutes."
        db.commit()

        log_audit_event(
            db, action="AUTH_LOGIN_FAILED", resource_type="auth",
            user_id=user.id, username=user.username,
            details=f"Invalid password (attempt {user.failed_login_attempts}/{settings.MAX_FAILED_LOGIN_ATTEMPTS}).{lockout_msg}",
            status="failed", client_ip=client_ip
        )
        if lockout_msg:
            return None, f"Maximum login attempts exceeded.{lockout_msg}"
        return None, f"Invalid credentials. ({settings.MAX_FAILED_LOGIN_ATTEMPTS - user.failed_login_attempts} attempts remaining)"

    # Login successful: Reset lockout counter & record login
    user.failed_login_attempts = 0
    user.locked_until = None
    user.last_login_at = datetime.now(timezone.utc)
    user.last_login_ip = client_ip
    db.commit()

    log_audit_event(
        db, action="AUTH_LOGIN_SUCCESS", resource_type="auth",
        user_id=user.id, username=user.username,
        details=f"User {user.username} logged in successfully",
        status="success", client_ip=client_ip
    )
    return user, None

# Session Handling
def create_user_session(
    db: Session,
    user_id: int,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None
) -> Tuple[str, str, UserSession]:
    """
    Creates a new user session, generates access and refresh tokens.
    Returns (access_token, refresh_token, session).
    """
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise ValueError("User not found")

    session_id = str(uuid.uuid4())
    access_token = create_access_token(user.id, user.username, user.role)
    refresh_token, refresh_expires_at = create_refresh_token(user.id, session_id)

    session = UserSession(
        session_id=session_id,
        user_id=user.id,
        refresh_token_hash=hash_refresh_token(refresh_token),
        ip_address=ip_address,
        user_agent=user_agent,
        expires_at=refresh_expires_at,
        is_revoked=False
    )
    db.add(session)
    db.commit()
    db.refresh(session)
    return access_token, refresh_token, session

def refresh_user_session(
    db: Session,
    refresh_token: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None
) -> Tuple[Optional[str], Optional[str], Optional[User]]:
    """
    Validates refresh token and session, issues a new access token and rotated refresh token.
    """
    try:
        payload = decode_token(refresh_token)
        if payload.get("type") != "refresh":
            return None, None, None
        user_id = int(payload["sub"])
        session_id = payload.get("session_id")
    except Exception:
        return None, None, None

    session = db.query(UserSession).filter(
        UserSession.session_id == session_id,
        UserSession.user_id == user_id,
        UserSession.is_revoked == False
    ).first()

    if not session:
        return None, None, None

    # Check hash and expiration
    if session.refresh_token_hash != hash_refresh_token(refresh_token):
        return None, None, None

    now = datetime.now(timezone.utc)
    exp = session.expires_at.replace(tzinfo=timezone.utc) if session.expires_at.tzinfo is None else session.expires_at
    if now > exp:
        session.is_revoked = True
        db.commit()
        return None, None, None

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active or user.is_locked():
        return None, None, None

    # Rotate refresh token
    new_access_token = create_access_token(user.id, user.username, user.role)
    new_refresh_token, new_exp = create_refresh_token(user.id, session_id)
    session.refresh_token_hash = hash_refresh_token(new_refresh_token)
    session.expires_at = new_exp
    session.last_activity_at = now
    if ip_address:
        session.ip_address = ip_address
    if user_agent:
        session.user_agent = user_agent
    db.commit()

    return new_access_token, new_refresh_token, user

def revoke_session(db: Session, session_id: str, user_id: Optional[int] = None) -> bool:
    query = db.query(UserSession).filter(UserSession.session_id == session_id)
    if user_id:
        query = query.filter(UserSession.user_id == user_id)
    session = query.first()
    if session:
        session.is_revoked = True
        db.commit()
        return True
    return False

# Password Reset Flow
def create_password_reset_token(db: Session, user: User) -> str:
    reset_token = secrets.token_urlsafe(32)
    user.password_reset_token = reset_token
    user.password_reset_expires_at = datetime.now(timezone.utc) + timedelta(hours=1)
    db.commit()
    return reset_token

def reset_user_password(db: Session, token: str, new_password: str) -> Tuple[bool, str]:
    user = db.query(User).filter(User.password_reset_token == token).first()
    if not user:
        return False, "Invalid or expired reset token"
    
    if not user.password_reset_expires_at:
        return False, "Invalid reset token"
        
    now = datetime.now(timezone.utc)
    exp = user.password_reset_expires_at.replace(tzinfo=timezone.utc) if user.password_reset_expires_at.tzinfo is None else user.password_reset_expires_at
    if now > exp:
        return False, "Password reset token has expired"

    user.hashed_password = hash_password(new_password)
    user.password_reset_token = None
    user.password_reset_expires_at = None
    user.failed_login_attempts = 0
    user.locked_until = None
    db.commit()

    # Revoke active sessions for security
    db.query(UserSession).filter(UserSession.user_id == user.id).update({"is_revoked": True})
    db.commit()

    log_audit_event(
        db, action="AUTH_PASSWORD_RESET", resource_type="auth",
        user_id=user.id, username=user.username,
        details="Password successfully reset via token",
        status="success"
    )
    return True, "Password reset successfully"

# Default permissions generator for standard users
def assign_default_permissions(db: Session, user_id: int):
    # Clear existing
    db.query(UserPermission).filter(UserPermission.user_id == user_id).delete()
    
    # Standard user permissions
    default_levels = {
        "overview": "read_only",
        "servers": "read_only",
        "terminal": "no_access",
        "processes": "read_only",
        "services": "read_only",
        "docker": "read_only",
        "k8s": "read_only",
        "pipelines": "read_only",
        "ansible": "no_access",
        "network": "read_only",
        "incidents": "read_only",
        "alerts": "read_only",
        "integrations": "no_access",
        "users": "no_access",
        "audit": "no_access",
        "settings": "no_access"
    }

    for mod in ALL_MODULES:
        lvl = default_levels.get(mod, "no_access")
        p = UserPermission(
            user_id=user_id,
            module=mod,
            access_level=lvl,
            allowed_resource_ids=None
        )
        db.add(p)
    db.commit()
