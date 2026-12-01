from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, ForeignKey
from datetime import datetime
from app.database import Base

class WatchdogSettings(Base):
    __tablename__ = "watchdog_settings"

    id = Column(Integer, primary_key=True, index=True)
    is_enabled = Column(Boolean, default=True)  # Master ON/OFF switch
    check_interval_seconds = Column(Integer, default=30)
    notify_on_recovery = Column(Boolean, default=True)
    notify_on_failure = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class AutoRecoveryRule(Base):
    __tablename__ = "auto_recovery_rules"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    target_type = Column(String(50), nullable=False)  # 'docker', 'systemd', 'http_site'
    target_name = Column(String(200), nullable=False)  # Container name, systemd service name, or site name
    
    # Associated resources
    server_id = Column(Integer, nullable=True)
    server_name = Column(String(100), nullable=True)
    docker_host_id = Column(Integer, nullable=True)
    site_monitor_id = Column(Integer, nullable=True)
    
    # Healthcheck options
    health_url = Column(String(500), nullable=True)  # Optional HTTP health probe
    expected_status_code = Column(Integer, default=200)
    
    # Trigger thresholds
    failure_threshold = Column(Integer, default=3)  # Consecutive failures required (default 3)
    cooldown_seconds = Column(Integer, default=300)  # Cooldown between restarts (default 5 mins)
    max_restart_attempts = Column(Integer, default=3)  # Max restarts in rolling 1-hour window
    
    # Action configuration
    action_type = Column(String(50), default="restart")  # 'restart', 'start', 'custom_command'
    custom_command = Column(Text, nullable=True)  # Optional custom shell command over SSH
    
    # Rule control
    is_enabled = Column(Boolean, default=True)  # Individual Rule ON/OFF switch
    
    # Runtime status tracking
    consecutive_failures = Column(Integer, default=0)
    last_status = Column(String(50), default="healthy")  # 'healthy', 'unhealthy', 'recovering', 'cooldown'
    last_checked_at = Column(DateTime, nullable=True)
    last_restart_at = Column(DateTime, nullable=True)
    last_error_message = Column(Text, nullable=True)
    restart_count_window = Column(Integer, default=0)  # Count in current window
    window_start_at = Column(DateTime, nullable=True)
    
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class AutoRecoveryIncident(Base):
    __tablename__ = "auto_recovery_incidents"

    id = Column(Integer, primary_key=True, index=True)
    rule_id = Column(Integer, index=True, nullable=True)
    rule_name = Column(String(100), nullable=False)
    target_type = Column(String(50), nullable=False)  # 'docker', 'systemd', 'http_site'
    target_name = Column(String(200), nullable=False)
    server_id = Column(Integer, nullable=True)
    server_name = Column(String(100), nullable=True)
    
    trigger_reason = Column(Text, nullable=False)  # e.g. "Failed 3 consecutive health checks: Connection refused"
    action_taken = Column(String(250), nullable=False)  # e.g. "Restarted container 'billing-api'"
    status = Column(String(50), default="in_progress")  # 'restarted_healthy', 'restarted_unhealthy', 'failed', 'in_progress'
    recovery_duration_seconds = Column(Integer, nullable=True)  # e.g. 12
    summary_message = Column(Text, nullable=True)  # e.g. "Service billing-api failed at 03:14 AM — restarted automatically, healthy after 12s."
    log_details = Column(Text, nullable=True)  # Command output / stack trace
    
    created_at = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)
