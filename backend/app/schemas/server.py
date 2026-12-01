from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, Literal
from datetime import datetime

class ServerBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Server identifier or hostname")
    ip_address: str = Field(..., min_length=1, max_length=45, description="IP address or resolvable hostname")
    ssh_port: int = Field(22, ge=1, le=65535, description="SSH port (default 22)")
    username: str = Field("root", min_length=1, max_length=50, description="SSH username")
    auth_type: Literal["password", "key"] = Field("password", description="Authentication type")

class ServerCreate(ServerBase):
    credential: Optional[str] = Field(None, description="Password or SSH private key content (never returned via API)")

class ServerUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    ip_address: Optional[str] = Field(None, min_length=1, max_length=45)
    ssh_port: Optional[int] = Field(None, ge=1, le=65535)
    username: Optional[str] = Field(None, min_length=1, max_length=50)
    auth_type: Optional[Literal["password", "key"]] = None
    credential: Optional[str] = Field(None, description="Provide new credential to update, or leave empty to keep existing")

class ServerResponse(ServerBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: str
    status_message: Optional[str] = None
    os_info: Optional[str] = None
    cpu_cores: Optional[int] = None
    total_ram_mb: Optional[float] = None
    total_disk_gb: Optional[float] = None
    uptime_seconds: Optional[int] = None
    last_cpu_percent: Optional[float] = None
    last_ram_percent: Optional[float] = None
    last_disk_percent: Optional[float] = None
    last_swap_percent: Optional[float] = None
    last_checked_at: Optional[datetime] = None
    agent_token: Optional[str] = None
    last_heartbeat_at: Optional[datetime] = None
    net_in_kbps: Optional[float] = 0.0
    net_out_kbps: Optional[float] = 0.0
    load_1m: Optional[float] = 0.0
    created_at: datetime
    updated_at: datetime
    has_credential: bool = Field(..., description="Indicates whether encrypted credential is configured without revealing it")

class ConnectionTestResult(BaseModel):
    success: bool
    message: str
    latency_ms: Optional[float] = None
    server_os: Optional[str] = None
    tested_at: datetime
    ping_success: Optional[bool] = None
    ping_latency_ms: Optional[float] = None
    ssh_success: Optional[bool] = None
    ssh_latency_ms: Optional[float] = None
    port_open: Optional[bool] = None
