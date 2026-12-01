from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
import json
from app.database import Base

ALL_MODULES = [
    "overview",
    "servers",
    "terminal",
    "processes",
    "services",
    "docker",
    "k8s",
    "pipelines",
    "ansible",
    "network",
    "incidents",
    "alerts",
    "watchdog",
    "integrations",
    "users",
    "audit",
    "settings",
]

PERMISSION_LEVELS = [
    "no_access",
    "read_only",
    "read_write",
    "execute",
    "full_access",
]

# Hierarchy rank for permission evaluation
PERMISSION_HIERARCHY = {
    "no_access": 0,
    "read_only": 1,
    "read_write": 2,
    "execute": 3,
    "full_access": 4,
}

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    email = Column(String(100), unique=True, index=True, nullable=False)
    full_name = Column(String(100), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), default="user", nullable=False) # "admin" or "user"
    is_active = Column(Boolean, default=True)
    is_admin = Column(Boolean, default=False)
    
    # Security tracking
    failed_login_attempts = Column(Integer, default=0)
    locked_until = Column(DateTime, nullable=True)
    password_reset_token = Column(String(255), nullable=True)
    password_reset_expires_at = Column(DateTime, nullable=True)
    mfa_enabled = Column(Boolean, default=False)
    mfa_secret = Column(String(100), nullable=True)
    
    # Lifecycle
    expires_at = Column(DateTime, nullable=True)
    last_login_at = Column(DateTime, nullable=True)
    last_login_ip = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    # Relationships
    permissions = relationship("UserPermission", back_populates="user", cascade="all, delete-orphan", lazy="joined")
    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")

    def get_permission_level(self, module: str) -> str:
        """Admins always get full_access; otherwise lookup user permissions."""
        if self.role == "admin" or self.is_admin:
            return "full_access"
        for p in self.permissions:
            if p.module == module:
                return p.access_level
        # Default fallback for standard user
        if module in ["overview", "servers", "processes", "services", "docker", "k8s", "pipelines", "network", "incidents", "alerts", "ansible"]:
            return "read_only"
        return "no_access"

    def can_access(self, module: str, required_level: str = "read_only") -> bool:
        if not self.is_active:
            return False
        # Check account expiration
        if self.expires_at and datetime.now(timezone.utc) > self.expires_at.replace(tzinfo=timezone.utc if self.expires_at.tzinfo is None else self.expires_at.tzinfo):
            return False
        actual_level = self.get_permission_level(module)
        return PERMISSION_HIERARCHY.get(actual_level, 0) >= PERMISSION_HIERARCHY.get(required_level, 0)

    def is_locked(self) -> bool:
        if self.locked_until:
            now = datetime.now(timezone.utc)
            locked_dt = self.locked_until.replace(tzinfo=timezone.utc) if self.locked_until.tzinfo is None else self.locked_until
            return now < locked_dt
        return False


class UserPermission(Base):
    __tablename__ = "user_permissions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    module = Column(String(50), nullable=False, index=True)
    access_level = Column(String(20), default="read_only", nullable=False) # "no_access", "read_only", "read_write", "execute", "full_access"
    allowed_resource_ids = Column(Text, nullable=True) # JSON list string e.g. ["srv-1"]
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="permissions")

    def get_resource_ids(self):
        if not self.allowed_resource_ids:
            return []
        try:
            return json.loads(self.allowed_resource_ids)
        except Exception:
            return []


class UserSession(Base):
    __tablename__ = "user_sessions"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(String(100), unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    refresh_token_hash = Column(String(255), nullable=True, index=True)
    ip_address = Column(String(50), nullable=True)
    user_agent = Column(String(255), nullable=True)
    is_revoked = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    expires_at = Column(DateTime, nullable=False)
    last_activity_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    user = relationship("User", back_populates="sessions")
