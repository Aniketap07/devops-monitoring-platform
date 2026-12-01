from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from app.database import Base

class DockerHost(Base):
    __tablename__ = "docker_hosts"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    host_url = Column(String(255), default="local", nullable=False) # 'local', 'unix:///var/run/docker.sock', 'tcp://192.168.1.10:2375'
    server_id = Column(Integer, ForeignKey("servers.id", ondelete="SET NULL"), nullable=True)
    is_local = Column(Boolean, default=True)
    status = Column(String(20), default="active") # 'active', 'unreachable', 'disabled'
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))

    server = relationship("Server", backref="docker_hosts", lazy="joined")
