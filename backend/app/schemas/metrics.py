from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime

class ServerMetrics(BaseModel):
    server_id: int
    server_name: str
    status: str
    cpu_percent: float
    ram_percent: float
    ram_used_mb: float
    ram_total_mb: float
    disk_percent: float
    disk_used_gb: float
    disk_total_gb: float
    swap_percent: float
    swap_used_mb: float
    swap_total_mb: float
    uptime_seconds: int
    uptime_formatted: str
    os_info: str
    load_average: Optional[List[float]] = None
    timestamp: datetime
    is_simulated: bool = False
    details: Optional[str] = None
