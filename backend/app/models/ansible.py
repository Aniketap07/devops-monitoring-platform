from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, Boolean, Float, DateTime
from app.database import Base

class AnsiblePlaybook(Base):
    __tablename__ = "ansible_playbooks"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    description = Column(String(255), nullable=True)
    category = Column(String(50), default="General")  # Security, Provisioning, Maintenance, Application
    yaml_content = Column(Text, nullable=False)
    variables = Column(Text, default="{}")  # JSON string of default extra-vars
    is_builtin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

class AnsibleJob(Base):
    __tablename__ = "ansible_jobs"

    id = Column(Integer, primary_key=True, index=True)
    playbook_id = Column(Integer, nullable=True)
    playbook_name = Column(String(150), nullable=False)
    target_type = Column(String(50), default="all")  # all, server, group
    target_summary = Column(String(255), default="all servers")
    status = Column(String(50), default="running")  # running, success, failed, canceled
    check_mode = Column(Boolean, default=False)  # dry-run
    started_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    completed_at = Column(DateTime, nullable=True)
    duration_seconds = Column(Float, default=0.0)
    recap_ok = Column(Integer, default=0)
    recap_changed = Column(Integer, default=0)
    recap_unreachable = Column(Integer, default=0)
    recap_failed = Column(Integer, default=0)
    recap_skipped = Column(Integer, default=0)
    output_log = Column(Text, default="")
