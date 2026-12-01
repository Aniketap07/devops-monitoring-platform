from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Dict, Any
from datetime import datetime

class PlaybookCreateInput(BaseModel):
    name: str
    description: Optional[str] = None
    category: str = "General"
    yaml_content: str
    variables: Optional[str] = "{}"

class PlaybookUpdateInput(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    yaml_content: Optional[str] = None
    variables: Optional[str] = None

class PlaybookResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: Optional[str] = None
    category: str
    yaml_content: str
    variables: str
    is_builtin: bool
    created_at: datetime
    updated_at: datetime

class PlaybookRunRequest(BaseModel):
    playbook_id: int
    target_server_ids: List[int] = []  # empty means all servers
    check_mode: bool = False
    extra_vars: Optional[Dict[str, Any]] = {}

class AdHocRunRequest(BaseModel):
    module: str = "ping"  # ping, command, shell, service, apt
    args: str = ""
    target_server_ids: List[int] = []

class AdHocHostResult(BaseModel):
    server_id: int
    server_name: str
    host: str
    success: bool
    changed: bool
    output: str
    duration_ms: int

class AdHocRunResponse(BaseModel):
    module: str
    args: str
    results: List[AdHocHostResult]
    summary: str

class AnsibleJobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    playbook_id: Optional[int] = None
    playbook_name: str
    target_type: str
    target_summary: str
    status: str
    check_mode: bool
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_seconds: float
    recap_ok: int
    recap_changed: int
    recap_unreachable: int
    recap_failed: int
    recap_skipped: int
    output_log: str

class AnsibleStatsResponse(BaseModel):
    total_playbooks: int
    total_jobs: int
    successful_jobs: int
    failed_jobs: int
    success_rate_percent: float
    total_managed_hosts: int
