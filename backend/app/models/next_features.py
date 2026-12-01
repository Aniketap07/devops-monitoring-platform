from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text, BigInteger
from datetime import datetime
from app.database import Base

class SSLCertificate(Base):
    __tablename__ = "ssl_certificates"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, nullable=True)
    domain = Column(String(255), nullable=False, index=True)
    port = Column(Integer, default=443)
    issuer = Column(String(255), nullable=True)
    subject = Column(String(255), nullable=True)
    valid_from = Column(DateTime, nullable=True)
    valid_to = Column(DateTime, nullable=True)
    days_remaining = Column(Integer, default=0)
    status = Column(String(20), default="valid") # valid, warning, expired, error
    error_message = Column(Text, nullable=True)
    last_checked_at = Column(DateTime, default=datetime.utcnow)

class DeployPipeline(Base):
    __tablename__ = "deploy_pipelines"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, nullable=False)
    name = Column(String(100), nullable=False)
    repo_url = Column(String(500), nullable=False)
    branch = Column(String(100), default="main")
    target_dir = Column(String(500), default="/var/www/app")
    deploy_script = Column(Text, default="git pull origin main && docker compose up -d --build")
    webhook_token = Column(String(100), unique=True, index=True)
    last_status = Column(String(20), default="idle") # idle, running, success, failed
    last_deployed_at = Column(DateTime, nullable=True)
    last_log = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class BackupRecord(Base):
    __tablename__ = "backup_records"

    id = Column(Integer, primary_key=True, index=True)
    server_id = Column(Integer, nullable=False)
    server_name = Column(String(100), nullable=False)
    name = Column(String(150), nullable=False)
    backup_type = Column(String(50), default="directory") # directory, postgres, mysql, custom
    source_path = Column(String(500), nullable=False)
    archive_path = Column(String(500), nullable=False)
    size_bytes = Column(BigInteger, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
