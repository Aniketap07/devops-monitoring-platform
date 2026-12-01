from sqlalchemy import Column, Integer, String, Float, DateTime, Text, Boolean, ForeignKey, Index
from datetime import datetime, timezone
from app.database import Base

class Server(Base):
    __tablename__ = "servers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    ip_address = Column(String(45), nullable=False)
    ssh_port = Column(Integer, default=22, nullable=False)
    username = Column(String(50), default="root", nullable=False)
    auth_type = Column(String(20), default="password", nullable=False) # 'password' or 'key'
    
    # Encrypted stored credential (AES-256 Fernet)
    # NEVER exposed in response schemas
    encrypted_credential = Column(Text, nullable=True)
    
    # Monitored state
    status = Column(String(20), default="unknown", nullable=False) # 'online', 'offline', 'warning', 'error', 'unknown'
    status_message = Column(Text, nullable=True)
    
    # System info cached
    os_info = Column(String(150), nullable=True)
    cpu_cores = Column(Integer, nullable=True)
    total_ram_mb = Column(Float, nullable=True)
    total_disk_gb = Column(Float, nullable=True)
    uptime_seconds = Column(Integer, nullable=True)
    
    # Last monitoring snapshot
    last_cpu_percent = Column(Float, nullable=True)
    last_ram_percent = Column(Float, nullable=True)
    last_disk_percent = Column(Float, nullable=True)
    last_swap_percent = Column(Float, nullable=True)
    last_checked_at = Column(DateTime, nullable=True)

    # Sustained threshold breach tracking (for duration alerts)
    cpu_high_since = Column(DateTime, nullable=True)
    ram_high_since = Column(DateTime, nullable=True)
    disk_high_since = Column(DateTime, nullable=True)

    # Lightweight Agent & Node Monitoring fields
    agent_token = Column(String(100), unique=True, index=True, nullable=True)
    agent_version = Column(String(50), nullable=True)
    last_heartbeat_at = Column(DateTime, nullable=True)
    heartbeat_timeout_seconds = Column(Integer, default=60, nullable=False)
    net_in_kbps = Column(Float, default=0.0, nullable=True)
    net_out_kbps = Column(Float, default=0.0, nullable=True)
    load_1m = Column(Float, default=0.0, nullable=True)
    load_5m = Column(Float, default=0.0, nullable=True)
    load_15m = Column(Float, default=0.0, nullable=True)
    cpu_temp = Column(Float, nullable=True)

    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

class ServerMetricHistory(Base):
    __tablename__ = "server_metric_history"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="CASCADE"), nullable=False, index=True)
    timestamp = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True, nullable=False)
    
    cpu_percent = Column(Float, nullable=False)
    ram_percent = Column(Float, nullable=False)
    ram_used_mb = Column(Float, nullable=True)
    ram_total_mb = Column(Float, nullable=True)
    disk_percent = Column(Float, nullable=False)
    disk_used_gb = Column(Float, nullable=True)
    disk_total_gb = Column(Float, nullable=True)
    net_in_kbps = Column(Float, default=0.0, nullable=True)
    net_out_kbps = Column(Float, default=0.0, nullable=True)
    load_1m = Column(Float, default=0.0, nullable=True)

    # Index for fast time-range queries
    __table_args__ = (
        Index("idx_metric_history_server_time", "server_id", "timestamp"),
    )
