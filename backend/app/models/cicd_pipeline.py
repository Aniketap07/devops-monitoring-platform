from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, Text
from datetime import datetime, timezone
from app.database import Base

class CicdPipeline(Base):
    __tablename__ = "cicd_pipelines"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False) # e.g. "Main Backend CI/CD"
    jenkins_url = Column(String(500), nullable=False) # e.g. "http://192.168.1.100:8080" or "https://jenkins.mycompany.com"
    job_name = Column(String(255), nullable=False) # e.g. "backend-deploy"
    organization = Column(String(100), nullable=True) # e.g. "Project Q Organization", "Toshal Common"
    username = Column(String(100), nullable=True) # Jenkins username
    api_token = Column(String(500), nullable=True) # Jenkins API token or password
    branch = Column(String(100), default="main", nullable=True)
    status = Column(String(30), default="UNKNOWN") # SUCCESS, BUILDING, FAILURE, UNSTABLE, ABORTED, UNKNOWN
    last_build_number = Column(Integer, nullable=True) # e.g. 142
    last_build_url = Column(String(500), nullable=True)
    last_duration_seconds = Column(Float, nullable=True)
    last_run_at = Column(DateTime, nullable=True)
    git_commit = Column(String(255), nullable=True) # Commit author/message/hash
    stages_json = Column(Text, nullable=True) # JSON array of {name, status, duration_ms}
    branches_json = Column(Text, nullable=True) # JSON array of {name, status, last_build_number, last_duration_seconds, last_build_url, last_run_at}
    health_score = Column(Integer, nullable=True) # 0 - 100%
    error_message = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))
