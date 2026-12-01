from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
from datetime import datetime

# 1. Deploy Container Schema
class DeployContainerRequest(BaseModel):
    host_id: int
    image: str = Field(..., description="Docker image tag, e.g. nginx:alpine or redis:alpine")
    name: Optional[str] = Field(None, description="Custom container name")
    ports: Optional[List[str]] = Field(default=[], description="Port mappings, e.g. ['8080:80', '6379:6379']")
    env_vars: Optional[List[str]] = Field(default=[], description="Environment variables, e.g. ['KEY=VALUE']")
    volumes: Optional[List[str]] = Field(default=[], description="Volume mounts, e.g. ['/data:/var/lib/data']")
    restart_policy: Optional[str] = Field(default="unless-stopped", description="always, unless-stopped, no, on-failure")

# 2. Systemd Service Schemas
class SystemService(BaseModel):
    name: str
    load: str
    active: str
    sub: str
    description: str

class SystemServicesResponse(BaseModel):
    server_id: int
    server_name: str
    services: List[SystemService]

class ServiceActionRequest(BaseModel):
    action: str = Field(..., description="start, stop, restart, enable, disable")

# 3. Server Remote Logs
class ServerLogResponse(BaseModel):
    server_id: int
    server_name: str
    file_path: str
    lines_returned: int
    content: str
    error: Optional[str] = None

# 4. Batch Script Runner
class BatchExecRequest(BaseModel):
    server_ids: List[int] = Field(..., min_length=1)
    command: str = Field(..., min_length=1)

class BatchExecServerResult(BaseModel):
    server_id: int
    server_name: str
    ip_address: str
    status: str # success, failed, error
    exit_code: int
    output: str
    duration_ms: int

class BatchExecResponse(BaseModel):
    command: str
    total_servers: int
    successful_count: int
    failed_count: int
    results: List[BatchExecServerResult]

# 5. Alerts & Thresholds
class AlertSettingsSchema(BaseModel):
    cpu_threshold: float = 85.0
    ram_threshold: float = 90.0
    disk_threshold: float = 85.0
    cpu_duration_seconds: int = 60
    ram_duration_seconds: int = 60
    disk_duration_seconds: int = 120
    cooldown_minutes: int = 15
    consecutive_failure_threshold: int = 1
    notify_recovery: bool = True
    alert_severity: str = "warning"

    # Email SMTP Settings
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_username: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_sender: Optional[str] = None
    smtp_use_tls: bool = True
    email_recipient: Optional[str] = None
    email_enabled: bool = False

    # Telegram
    telegram_bot_token: Optional[str] = None
    telegram_chat_id: Optional[str] = None
    telegram_enabled: bool = True

    # Webhooks
    webhook_url: Optional[str] = None
    webhook_method: str = "POST"
    webhook_headers: Optional[str] = None
    webhook_enabled: bool = True

    google_chat_webhook_url: Optional[str] = None
    google_chat_enabled: bool = True

    discord_webhook_url: Optional[str] = None
    discord_enabled: bool = True

    slack_webhook_url: Optional[str] = None
    slack_enabled: bool = True

    is_enabled: bool = True

class AlertResponse(BaseModel):
    id: int
    server_id: Optional[int] = None
    server_name: Optional[str] = None
    site_id: Optional[int] = None
    site_url: Optional[str] = None
    alert_type: str
    level: str
    message: str
    metric_value: Optional[float] = None
    threshold: Optional[float] = None
    is_resolved: bool
    is_acknowledged: bool = False
    acknowledged_at: Optional[datetime] = None
    acknowledged_by: Optional[str] = None
    resolved_by: Optional[str] = None
    notification_status: Optional[str] = "sent"
    notification_channel: Optional[str] = None
    first_triggered_at: Optional[datetime] = None
    last_triggered_at: Optional[datetime] = None
    created_at: datetime
    resolved_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)

class AlertAcknowledgeRequest(BaseModel):
    acknowledged_by: Optional[str] = "Admin"

class AlertResolveRequest(BaseModel):
    resolved_by: Optional[str] = "Admin"
    note: Optional[str] = None

class AlertStatsResponse(BaseModel):
    total_active: int
    critical_count: int
    warning_count: int
    resolved_count: int
    unacknowledged_count: int
    generated_today_count: int

class PingAlertRuleCreate(BaseModel):
    target: str
    label: Optional[str] = None
    loss_threshold_percent: float = 20.0
    latency_threshold_ms: Optional[float] = None
    consecutive_failures: int = 3
    level: str = "critical"
    is_enabled: bool = True
    notify_channels: bool = True

class PingAlertRuleResponse(PingAlertRuleCreate):
    id: int
    created_at: datetime
    model_config = ConfigDict(from_attributes=True)

class PingTriggerRequest(BaseModel):
    target: str
    label: Optional[str] = None
    packet_loss_percent: float
    rtt_avg_ms: Optional[float] = None
    server_id: Optional[int] = None
    server_name: Optional[str] = None
    is_test: Optional[bool] = False

class TestFunctionalityAlertRequest(BaseModel):
    functionality: str
    level: Optional[str] = "critical"
    target_name: Optional[str] = None
    custom_message: Optional[str] = None

# 6. Compose Stack
class DockerComposeStack(BaseModel):
    name: str
    host_id: int
    host_name: str
    status: str
    service_count: int
    services: List[str]
    container_ids: List[str]
