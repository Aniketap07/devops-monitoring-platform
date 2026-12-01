from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field

class PipelineStage(BaseModel):
    name: str
    status: str # SUCCESS, IN_PROGRESS, FAILED, ABORTED, SKIPPED, PAUSED
    duration_ms: Optional[int] = 0

class BranchInfo(BaseModel):
    name: str # e.g. "master", "develop"
    status: str = "UNKNOWN"
    last_build_number: Optional[int] = None
    last_duration_seconds: Optional[float] = None
    last_build_url: Optional[str] = None
    last_run_at: Optional[datetime] = None
    is_primary: bool = False

class PipelineCreate(BaseModel):
    name: str = Field(..., description="Display name for pipeline")
    jenkins_url: str = Field(..., description="Jenkins server URL, e.g. http://192.168.1.100:8080")
    job_name: str = Field(..., description="Jenkins job or pipeline name")
    organization: Optional[str] = None
    username: Optional[str] = None
    api_token: Optional[str] = None
    branch: Optional[str] = "main"

class PipelineUpdate(BaseModel):
    name: Optional[str] = None
    jenkins_url: Optional[str] = None
    job_name: Optional[str] = None
    organization: Optional[str] = None
    username: Optional[str] = None
    api_token: Optional[str] = None
    branch: Optional[str] = None
    is_active: Optional[bool] = None

class PipelineResponse(BaseModel):
    id: int
    name: str
    jenkins_url: str
    job_name: str
    organization: Optional[str] = None
    username: Optional[str] = None
    branch: Optional[str] = "main"
    status: str # SUCCESS, BUILDING, FAILURE, UNSTABLE, ABORTED, UNKNOWN
    last_build_number: Optional[int] = None
    last_build_url: Optional[str] = None
    last_duration_seconds: Optional[float] = None
    last_run_at: Optional[datetime] = None
    git_commit: Optional[str] = None
    stages: List[PipelineStage] = []
    branches: List[BranchInfo] = []
    health_score: Optional[int] = None
    error_message: Optional[str] = None
    is_active: bool = True
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True

class CicdSummary(BaseModel):
    total: int = 0
    success: int = 0
    building: int = 0
    failed: int = 0
    unstable: int = 0
    aborted: int = 0
    unknown: int = 0

class JenkinsTestRequest(BaseModel):
    jenkins_url: str
    job_name: str
    username: Optional[str] = None
    api_token: Optional[str] = None

class JenkinsTestResponse(BaseModel):
    success: bool
    status: str
    message: str
    last_build_number: Optional[int] = None
    last_build_status: Optional[str] = None

class DiscoveredRepo(BaseModel):
    name: str
    job_path: str
    status: str = "UNKNOWN"
    branch: Optional[str] = "master"
    active_branches: List[str] = []
    last_build_number: Optional[int] = None
    last_duration_seconds: Optional[float] = None
    health_score: Optional[int] = 100

class JenkinsDiscoverRequest(BaseModel):
    jenkins_url: str
    username: Optional[str] = None
    api_token: Optional[str] = None
    folder: Optional[str] = None # e.g. "toshal dash organization"

class JenkinsDiscoverResponse(BaseModel):
    success: bool
    message: str
    organization: Optional[str] = None
    total_found: int = 0
    top_level_folders: List[str] = []
    repositories: List[DiscoveredRepo] = []

class BatchImportRequest(BaseModel):
    jenkins_url: str
    username: Optional[str] = None
    api_token: Optional[str] = None
    pipelines: List[PipelineCreate]

