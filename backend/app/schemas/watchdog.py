from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime

class WatchdogSettingsBase(BaseModel):
    is_enabled: bool = True
    check_interval_seconds: int = Field(default=30, ge=10, le=3600)
    notify_on_recovery: bool = True
    notify_on_failure: bool = True

class WatchdogSettingsUpdate(BaseModel):
    is_enabled: Optional[bool] = None
    check_interval_seconds: Optional[int] = Field(default=None, ge=10, le=3600)
    notify_on_recovery: Optional[bool] = None
    notify_on_failure: Optional[bool] = None

class WatchdogSettingsResponse(WatchdogSettingsBase):
    id: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class AutoRecoveryRuleBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    target_type: str = Field(..., pattern="^(docker|systemd|http_site)$")
    target_name: str = Field(..., min_length=1, max_length=200)
    server_id: Optional[int] = None
    server_name: Optional[str] = None
    docker_host_id: Optional[int] = None
    site_monitor_id: Optional[int] = None
    health_url: Optional[str] = None
    expected_status_code: int = 200
    failure_threshold: int = Field(default=3, ge=1, le=20)
    cooldown_seconds: int = Field(default=300, ge=30, le=7200)
    max_restart_attempts: int = Field(default=3, ge=1, le=10)
    action_type: str = Field(default="restart", pattern="^(restart|start|custom_command)$")
    custom_command: Optional[str] = None
    is_enabled: bool = True

class AutoRecoveryRuleCreate(AutoRecoveryRuleBase):
    pass

class AutoRecoveryRuleUpdate(BaseModel):
    name: Optional[str] = None
    target_type: Optional[str] = None
    target_name: Optional[str] = None
    server_id: Optional[int] = None
    server_name: Optional[str] = None
    docker_host_id: Optional[int] = None
    site_monitor_id: Optional[int] = None
    health_url: Optional[str] = None
    expected_status_code: Optional[int] = None
    failure_threshold: Optional[int] = None
    cooldown_seconds: Optional[int] = None
    max_restart_attempts: Optional[int] = None
    action_type: Optional[str] = None
    custom_command: Optional[str] = None
    is_enabled: Optional[bool] = None

class AutoRecoveryRuleResponse(AutoRecoveryRuleBase):
    id: int
    consecutive_failures: int
    last_status: str
    last_checked_at: Optional[datetime] = None
    last_restart_at: Optional[datetime] = None
    last_error_message: Optional[str] = None
    restart_count_window: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True

class AutoRecoveryIncidentResponse(BaseModel):
    id: int
    rule_id: Optional[int] = None
    rule_name: str
    target_type: str
    target_name: str
    server_id: Optional[int] = None
    server_name: Optional[str] = None
    trigger_reason: str
    action_taken: str
    status: str
    recovery_duration_seconds: Optional[int] = None
    summary_message: Optional[str] = None
    log_details: Optional[str] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class WatchdogStatusOverview(BaseModel):
    is_enabled: bool
    total_rules: int
    active_rules: int
    incidents_today: int
    healthy_recoveries: int
    failed_recoveries: int
    last_cycle_at: Optional[datetime] = None
    active_recovering_count: int
