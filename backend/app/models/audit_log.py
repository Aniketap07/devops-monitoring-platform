from sqlalchemy import Column, Integer, String, Text, DateTime
from datetime import datetime, timezone
from app.database import Base

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, nullable=True, index=True)
    username = Column(String(100), nullable=True, index=True)
    action = Column(String(100), nullable=False) # e.g. "AUTH_LOGIN", "USER_CREATE", "PERMISSION_UPDATE", "SERVER_CREATE"
    resource_type = Column(String(50), nullable=False) # "auth", "user", "server", "docker", "system", etc.
    resource_id = Column(String(100), nullable=True)
    details = Column(Text, nullable=True)
    status = Column(String(20), default="success") # "success", "failed", "warning"
    client_ip = Column(String(50), nullable=True)
    timestamp = Column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
