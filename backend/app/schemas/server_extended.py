from pydantic import BaseModel, ConfigDict
from typing import List, Optional, Dict, Any

# 1. Live Process Explorer
class ProcessItem(BaseModel):
    pid: int
    user: str
    cpu_percent: float
    mem_percent: float
    vsz_mb: float
    rss_mb: float
    stat: str
    start_time: str
    command: str

class ProcessKillRequest(BaseModel):
    signal: int = 15  # 15=SIGTERM, 9=SIGKILL

class ProcessKillResponse(BaseModel):
    success: bool
    message: str

# 2. Linux Packages & Security Updates
class PackageItem(BaseModel):
    package_name: str
    current_version: str
    candidate_version: str
    is_security: bool

class PackageUpgradeCheckResponse(BaseModel):
    total_upgrades: int
    security_upgrades: int
    packages: List[PackageItem]

class PackageUpgradeRunResponse(BaseModel):
    success: bool
    output: str
    duration_ms: int

# 3. Network & DNS Diagnostics
class DiagnosticRunRequest(BaseModel):
    diag_type: str  # ping, dns, traceroute, curl
    target: str
    count: int = 4

class DiagnosticRunResponse(BaseModel):
    diag_type: str
    target: str
    success: bool
    output: str
    duration_ms: int

# 4. Database Inspector
class DbInspectRequest(BaseModel):
    db_type: str  # postgres, mysql, redis
    host: str = "127.0.0.1"
    port: Optional[int] = None
    username: Optional[str] = None
    password: Optional[str] = None
    database: Optional[str] = None

class DbInspectResponse(BaseModel):
    success: bool
    db_type: str
    version: Optional[str] = None
    uptime: Optional[str] = None
    active_connections: Optional[int] = None
    storage_usage: Optional[str] = None
    raw_details: Optional[str] = None
    error: Optional[str] = None
