from pydantic import BaseModel, ConfigDict, Field
from typing import Optional, List, Dict, Any
from datetime import datetime

class PermissionItem(BaseModel):
    module: str
    access_level: str
    allowed_resource_ids: Optional[List[str]] = None

class UserPermissionResponse(BaseModel):
    module: str
    access_level: str
    allowed_resource_ids: List[str] = []

class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    email: str
    full_name: Optional[str] = None
    role: str
    is_active: bool
    is_admin: bool
    failed_login_attempts: int = 0
    is_locked: bool = False
    locked_until: Optional[datetime] = None
    mfa_enabled: bool = False
    expires_at: Optional[datetime] = None
    last_login_at: Optional[datetime] = None
    last_login_ip: Optional[str] = None
    created_at: datetime
    permissions: List[UserPermissionResponse] = []

class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: str = Field(..., min_length=5)
    password: str = Field(..., min_length=6)
    full_name: Optional[str] = None
    role: str = Field("user", pattern="^(admin|user)$")
    is_active: bool = True
    expires_at: Optional[datetime] = None
    permissions: Optional[List[PermissionItem]] = None

class UserUpdate(BaseModel):
    email: Optional[str] = None
    full_name: Optional[str] = None
    role: Optional[str] = Field(None, pattern="^(admin|user)$")
    is_active: Optional[bool] = None
    expires_at: Optional[datetime] = None
    password: Optional[str] = Field(None, min_length=6)

class UserStatusUpdate(BaseModel):
    is_active: bool

class AdminPasswordReset(BaseModel):
    new_password: str = Field(..., min_length=6)

class UserPermissionsUpdate(BaseModel):
    permissions: List[PermissionItem]

class UserStatsResponse(BaseModel):
    total_users: int
    active_users: int
    disabled_users: int
    admin_users: int
    standard_users: int
    recent_logins_count: int
    locked_users_count: int
