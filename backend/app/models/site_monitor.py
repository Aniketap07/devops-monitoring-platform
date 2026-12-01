from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text
from datetime import datetime
from app.database import Base

class SiteMonitor(Base):
    __tablename__ = "site_monitors"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    url = Column(String(500), nullable=False)
    protocol = Column(String(10), default="https") # http, https
    monitoring_node = Column(String(100), default="Central Node")
    request_method = Column(String(10), default="GET") # GET, HEAD, POST
    check_interval = Column(Integer, default=60) # in seconds: 30, 60, 120, 300
    timeout_seconds = Column(Integer, default=10)
    expected_status_code = Column(Integer, default=200)
    keyword_check = Column(String(255), nullable=True)
    follow_redirects = Column(Boolean, default=True)
    ssl_monitoring_enabled = Column(Boolean, default=True)
    custom_headers = Column(Text, nullable=True) # JSON dictionary string
    auth_type = Column(String(20), default="none") # none, basic, bearer
    auth_credentials = Column(Text, nullable=True) # Encrypted or JSON string
    is_active = Column(Boolean, default=True)

    # Smart Alert Rules per site
    consecutive_failures = Column(Integer, default=0)
    consecutive_failure_threshold = Column(Integer, default=1)
    consecutive_slow_checks = Column(Integer, default=0)
    slow_threshold_ms = Column(Integer, default=1500)
    recovery_threshold = Column(Integer, default=1)
    consecutive_successes = Column(Integer, default=0)
    cooldown_minutes = Column(Integer, default=15)
    last_alert_sent_at = Column(DateTime, nullable=True)
    last_successful_check_at = Column(DateTime, nullable=True)
    last_failed_check_at = Column(DateTime, nullable=True)
    ssl_expiry_threshold_days = Column(Integer, default=30)
    notify_on_down = Column(Boolean, default=True)
    notify_on_recovery = Column(Boolean, default=True)
    notify_on_ssl = Column(Boolean, default=True)
    notify_on_slow = Column(Boolean, default=False)

    # Status & Telemetry
    status = Column(String(20), default="pending") # up, down, degraded, pending, paused
    last_status_code = Column(Integer, nullable=True)
    last_response_time_ms = Column(Integer, nullable=True)
    uptime_percentage = Column(Float, default=100.0)
    total_checks = Column(Integer, default=0)
    successful_checks = Column(Integer, default=0)
    ssl_days_remaining = Column(Integer, nullable=True)
    last_error_message = Column(Text, nullable=True)
    last_checked_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class SiteCheckLog(Base):
    __tablename__ = "site_check_logs"

    id = Column(Integer, primary_key=True, index=True)
    site_id = Column(Integer, index=True, nullable=False)
    status_code = Column(Integer, nullable=True)
    response_time_ms = Column(Integer, default=0)
    dns_lookup_ms = Column(Integer, nullable=True)
    tcp_connect_ms = Column(Integer, nullable=True)
    tls_handshake_ms = Column(Integer, nullable=True)
    redirect_count = Column(Integer, default=0)
    redirect_url = Column(String(500), nullable=True)
    ssl_valid = Column(Boolean, nullable=True)
    ssl_expiry_date = Column(DateTime, nullable=True)
    ssl_issuer = Column(String(255), nullable=True)
    is_up = Column(Boolean, default=True)
    error_message = Column(Text, nullable=True)
    checked_at = Column(DateTime, default=datetime.utcnow)
