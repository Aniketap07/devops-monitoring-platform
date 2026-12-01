from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text
from datetime import datetime
from app.database import Base

class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, nullable=True)
    server_name = Column(String(100), nullable=True)
    site_id = Column(Integer, index=True, nullable=True)
    site_url = Column(String(500), nullable=True)
    alert_type = Column(String(50), nullable=False) # site_down, site_recovered, site_slow, ssl_expiring, cpu, ram, disk, ping_loss
    level = Column(String(20), default="warning")   # info, warning, critical
    message = Column(Text, nullable=False)
    metric_value = Column(Float, nullable=True)
    threshold = Column(Float, nullable=True)
    is_resolved = Column(Boolean, default=False)
    is_acknowledged = Column(Boolean, default=False)
    acknowledged_at = Column(DateTime, nullable=True)
    acknowledged_by = Column(String(100), nullable=True)
    resolved_by = Column(String(100), nullable=True)
    notification_status = Column(String(50), default="sent") # sent, failed, pending, none
    notification_channel = Column(String(100), nullable=True)
    first_triggered_at = Column(DateTime, default=datetime.utcnow)
    last_triggered_at = Column(DateTime, default=datetime.utcnow)
    created_at = Column(DateTime, default=datetime.utcnow)
    resolved_at = Column(DateTime, nullable=True)

class AlertSettings(Base):
    __tablename__ = "alert_settings"

    id = Column(Integer, primary_key=True, index=True)
    cpu_threshold = Column(Float, default=85.0)
    ram_threshold = Column(Float, default=90.0)
    disk_threshold = Column(Float, default=85.0)
    cpu_duration_seconds = Column(Integer, default=60)
    ram_duration_seconds = Column(Integer, default=60)
    disk_duration_seconds = Column(Integer, default=120)
    cooldown_minutes = Column(Integer, default=15)
    consecutive_failure_threshold = Column(Integer, default=1)
    notify_recovery = Column(Boolean, default=True)
    alert_severity = Column(String(20), default="warning")

    # Email SMTP settings
    smtp_host = Column(String(200), nullable=True)
    smtp_port = Column(Integer, default=587)
    smtp_username = Column(String(200), nullable=True)
    smtp_password = Column(String(200), nullable=True)
    smtp_sender = Column(String(200), nullable=True)
    smtp_use_tls = Column(Boolean, default=True)
    email_recipient = Column(String(500), nullable=True)
    email_enabled = Column(Boolean, default=False)

    # Telegram
    telegram_bot_token = Column(String(200), nullable=True)
    telegram_chat_id = Column(String(100), nullable=True)
    telegram_enabled = Column(Boolean, default=True)

    # Google Chat
    google_chat_webhook_url = Column(String(500), nullable=True)
    google_chat_enabled = Column(Boolean, default=True)

    # Discord & Slack
    discord_webhook_url = Column(String(500), nullable=True)
    discord_enabled = Column(Boolean, default=True)
    slack_webhook_url = Column(String(500), nullable=True)
    slack_enabled = Column(Boolean, default=True)

    # Generic Webhook
    webhook_url = Column(String(500), nullable=True)
    webhook_method = Column(String(10), default="POST")
    webhook_headers = Column(Text, nullable=True)
    webhook_enabled = Column(Boolean, default=True)

    is_enabled = Column(Boolean, default=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class PingAlertRule(Base):
    __tablename__ = "ping_alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    target = Column(String(200), nullable=False)
    label = Column(String(200), nullable=True)
    loss_threshold_percent = Column(Float, default=20.0)
    latency_threshold_ms = Column(Float, nullable=True)
    consecutive_failures = Column(Integer, default=1)
    level = Column(String(20), default="critical")
    is_enabled = Column(Boolean, default=True)
    notify_channels = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
