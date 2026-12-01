from pydantic import BaseModel, ConfigDict
from typing import Optional, List, Dict, Any
from datetime import datetime

class SiteCheckLogResponse(BaseModel):
    id: int
    site_id: int
    status_code: Optional[int] = None
    response_time_ms: int
    dns_lookup_ms: Optional[int] = None
    tcp_connect_ms: Optional[int] = None
    tls_handshake_ms: Optional[int] = None
    redirect_count: int = 0
    redirect_url: Optional[str] = None
    ssl_valid: Optional[bool] = None
    ssl_expiry_date: Optional[datetime] = None
    ssl_issuer: Optional[str] = None
    is_up: bool
    error_message: Optional[str] = None
    checked_at: datetime

    model_config = ConfigDict(from_attributes=True)

class SiteMonitorCreate(BaseModel):
    name: str
    url: str
    protocol: str = "https"
    monitoring_node: str = "Central Node"
    request_method: str = "GET"
    check_interval: int = 60
    timeout_seconds: int = 10
    expected_status_code: int = 200
    keyword_check: Optional[str] = None
    follow_redirects: bool = True
    ssl_monitoring_enabled: bool = True
    custom_headers: Optional[str] = None
    auth_type: str = "none"
    auth_credentials: Optional[str] = None

    # Alert rules
    consecutive_failure_threshold: int = 1
    slow_threshold_ms: int = 1500
    recovery_threshold: int = 1
    cooldown_minutes: int = 15
    ssl_expiry_threshold_days: int = 30
    notify_on_down: bool = True
    notify_on_recovery: bool = True
    notify_on_ssl: bool = True
    notify_on_slow: bool = False

class SiteMonitorUpdate(BaseModel):
    name: Optional[str] = None
    url: Optional[str] = None
    protocol: Optional[str] = None
    monitoring_node: Optional[str] = None
    request_method: Optional[str] = None
    check_interval: Optional[int] = None
    timeout_seconds: Optional[int] = None
    expected_status_code: Optional[int] = None
    keyword_check: Optional[str] = None
    follow_redirects: Optional[bool] = None
    ssl_monitoring_enabled: Optional[bool] = None
    custom_headers: Optional[str] = None
    auth_type: Optional[str] = None
    auth_credentials: Optional[str] = None
    is_active: Optional[bool] = None

    consecutive_failure_threshold: Optional[int] = None
    slow_threshold_ms: Optional[int] = None
    recovery_threshold: Optional[int] = None
    cooldown_minutes: Optional[int] = None
    ssl_expiry_threshold_days: Optional[int] = None
    notify_on_down: Optional[bool] = None
    notify_on_recovery: Optional[bool] = None
    notify_on_ssl: Optional[bool] = None
    notify_on_slow: Optional[bool] = None

class SiteMonitorResponse(BaseModel):
    id: int
    name: str
    url: str
    protocol: Optional[str] = "https"
    monitoring_node: Optional[str] = "Central Node"
    request_method: str = "GET"
    check_interval: int
    timeout_seconds: int
    expected_status_code: int
    keyword_check: Optional[str] = None
    follow_redirects: bool = True
    ssl_monitoring_enabled: bool = True
    custom_headers: Optional[str] = None
    auth_type: str = "none"
    is_active: bool

    consecutive_failures: int = 0
    consecutive_failure_threshold: int = 1
    consecutive_slow_checks: int = 0
    slow_threshold_ms: int = 1500
    recovery_threshold: int = 1
    cooldown_minutes: int = 15
    ssl_expiry_threshold_days: int = 30
    notify_on_down: bool = True
    notify_on_recovery: bool = True
    notify_on_ssl: bool = True
    notify_on_slow: bool = False

    status: str
    last_status_code: Optional[int] = None
    last_response_time_ms: Optional[int] = None
    uptime_percentage: float = 100.0
    total_checks: int = 0
    successful_checks: int = 0
    ssl_days_remaining: Optional[int] = None
    last_error_message: Optional[str] = None
    last_checked_at: Optional[datetime] = None
    last_successful_check_at: Optional[datetime] = None
    last_failed_check_at: Optional[datetime] = None
    created_at: datetime
    recent_checks: List[SiteCheckLogResponse] = []

    model_config = ConfigDict(from_attributes=True)

class SiteTestProbeRequest(BaseModel):
    url: str
    request_method: str = "GET"
    timeout_seconds: int = 10
    custom_headers: Optional[str] = None
    auth_type: str = "none"
    auth_credentials: Optional[str] = None

class SiteTestProbeResponse(BaseModel):
    is_up: bool
    status_code: Optional[int] = None
    response_time_ms: int
    dns_lookup_ms: Optional[int] = None
    tcp_connect_ms: Optional[int] = None
    tls_handshake_ms: Optional[int] = None
    redirect_count: int = 0
    ssl_days_remaining: Optional[int] = None
    ssl_valid: Optional[bool] = None
    ssl_issuer: Optional[str] = None
    error_message: Optional[str] = None

class SiteStatsResponse(BaseModel):
    total_sites: int
    up_sites: int
    down_sites: int
    degraded_sites: int = 0
    paused_sites: int
    avg_response_time_ms: int
    overall_uptime_percentage: float
    active_alerts_count: int = 0

class SiteDetailResponse(BaseModel):
    site: SiteMonitorResponse
    uptime_24h: float
    uptime_7d: float
    uptime_30d: float
    avg_latency_24h: int
    recent_logs: List[SiteCheckLogResponse]
    latency_series_1h: List[Dict[str, Any]] = []
    latency_series_24h: List[Dict[str, Any]] = []
    latency_series_7d: List[Dict[str, Any]] = []

class SiteBatchToggleRequest(BaseModel):
    is_active: Optional[bool] = None
    site_ids: Optional[List[int]] = None

class SiteBatchToggleResponse(BaseModel):
    success: bool
    updated_count: int
    is_active: bool
    message: str

class SiteBatchAlertsRequest(BaseModel):
    site_ids: Optional[List[int]] = None
    all_alerts_enabled: Optional[bool] = None
    notify_on_down: Optional[bool] = None
    notify_on_recovery: Optional[bool] = None
    notify_on_ssl: Optional[bool] = None
    notify_on_slow: Optional[bool] = None
    consecutive_failure_threshold: Optional[int] = None
    slow_threshold_ms: Optional[int] = None
    ssl_expiry_threshold_days: Optional[int] = None
    cooldown_minutes: Optional[int] = None

class SiteBatchAlertsResponse(BaseModel):
    success: bool
    updated_count: int
    message: str
