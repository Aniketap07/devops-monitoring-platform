from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from datetime import datetime

# 1. SFTP File Manager
class FileInfo(BaseModel):
    name: str
    path: str
    is_dir: bool
    size: int
    permissions: str
    modified_at: str

class FileListResponse(BaseModel):
    current_path: str
    parent_path: Optional[str] = None
    files: List[FileInfo]

class FileContentResponse(BaseModel):
    path: str
    content: str
    size: int
    is_truncated: bool = False

class FileWriteRequest(BaseModel):
    path: str
    content: str

# 2. Firewall & Open Ports Security
class OpenPort(BaseModel):
    protocol: str
    port: int
    bind_address: str
    process_name: str
    pid: Optional[int] = None
    is_public: bool

class UfwRule(BaseModel):
    number: Optional[int] = None
    to_port: str
    action: str
    from_ip: str

class FirewallStatusResponse(BaseModel):
    server_id: int
    server_name: str
    is_active: bool
    rules: List[UfwRule]
    open_ports: List[OpenPort]

class UfwRuleActionRequest(BaseModel):
    port: str
    proto: Optional[str] = "tcp"
    action: str = Field(..., description="allow, deny, delete")

# 3. Crontab Manager
class CronJob(BaseModel):
    id: int
    minute: str
    hour: str
    day_of_month: str
    month: str
    day_of_week: str
    command: str
    raw_line: str
    is_disabled: bool
    human_schedule: str

class CrontabResponse(BaseModel):
    server_id: int
    server_name: str
    jobs: List[CronJob]

class CronJobCreateRequest(BaseModel):
    minute: str = "*"
    hour: str = "*"
    day_of_month: str = "*"
    month: str = "*"
    day_of_week: str = "*"
    command: str

class CronRunNowResponse(BaseModel):
    exit_code: int
    output: str
    duration_ms: int

# 4. SSL Certificate Tracker
class SSLCertCheckRequest(BaseModel):
    domain: str
    port: int = 443
    server_id: Optional[int] = None

class SSLCertResponse(BaseModel):
    id: int
    server_id: Optional[int] = None
    domain: str
    port: int
    issuer: Optional[str] = None
    subject: Optional[str] = None
    valid_from: Optional[datetime] = None
    valid_to: Optional[datetime] = None
    days_remaining: int
    status: str
    error_message: Optional[str] = None
    last_checked_at: datetime

    model_config = ConfigDict(from_attributes=True)

# 5. CI/CD Deploy Pipelines
class DeployPipelineCreate(BaseModel):
    server_id: int
    name: str
    repo_url: str
    branch: str = "main"
    target_dir: str = "/var/www/app"
    deploy_script: str = "git pull origin main && docker compose up -d --build"

class DeployPipelineResponse(BaseModel):
    id: int
    server_id: int
    name: str
    repo_url: str
    branch: str
    target_dir: str
    deploy_script: str
    webhook_token: str
    last_status: str
    last_deployed_at: Optional[datetime] = None
    last_log: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class DeployRunResponse(BaseModel):
    success: bool
    exit_code: int
    log: str
    duration_ms: int

# 6. Backup Manager
class CreateBackupRequest(BaseModel):
    name: str
    source_path: str
    backup_type: str = "directory" # directory, postgres, mysql, custom

class BackupRecordResponse(BaseModel):
    id: int
    server_id: int
    server_name: str
    name: str
    backup_type: str
    source_path: str
    archive_path: str
    size_bytes: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
