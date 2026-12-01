from pydantic import BaseModel
from typing import List, Optional, Dict, Any

class LogEntry(BaseModel):
    id: str
    timestamp: str
    server_id: Optional[int] = None
    server_name: str
    source_type: str  # "docker", "system", "nginx", "app"
    source_name: str  # container name, service name (e.g. "nginx", "redis-cache", "sshd")
    level: str        # "ERROR", "WARNING", "INFO", "CRITICAL"
    message: str
    raw_data: Optional[Dict[str, Any]] = None

class CentralLogSearchRequest(BaseModel):
    query: Optional[str] = None
    server_id: Optional[int] = None
    source_type: Optional[str] = "all"  # all, docker, system, nginx
    level: Optional[str] = "all"        # all, error, warning, info, critical
    container_name: Optional[str] = None
    since_minutes: Optional[int] = 120
    limit: int = 150

class CentralLogSearchResponse(BaseModel):
    total_matched: int
    errors_count: int
    warnings_count: int
    info_count: int
    logs: List[LogEntry]
    active_sources: List[str] = []
    duration_ms: int = 0
