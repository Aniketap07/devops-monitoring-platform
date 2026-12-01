import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.devops_studio import (
    AnalyzeRepoRequest,
    AnalyzeRepoResponse,
    GenerateConfigRequest,
    GenerateConfigResponse,
    DeployToServerRequest,
    DeployToServerResponse
)
from app.services.devops_generator_service import (
    analyze_git_repository,
    generate_devops_bundle,
    deploy_bundle_to_remote_server
)
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.devops_studio_router")
router = APIRouter(
    prefix="/devops-studio",
    tags=["DevOps Studio & CI/CD Generator"],
    dependencies=[Depends(require_permission("pipelines", "read_only"))]
)

@router.post("/analyze-repo", response_model=AnalyzeRepoResponse)
def analyze_repository(payload: AnalyzeRepoRequest):
    """Analyzes a Git repository URL (e.g. GitHub/GitLab) to detect framework, ports, and databases."""
    try:
        return analyze_git_repository(payload)
    except Exception as e:
        logger.error(f"Error analyzing git repository: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to analyze repository: {str(e)}")

@router.post("/generate", response_model=GenerateConfigResponse)
def generate_configurations(payload: GenerateConfigRequest):
    """Generates production-grade Dockerfile, docker-compose.yml, nginx.conf, and Jenkinsfile."""
    try:
        return generate_devops_bundle(payload)
    except Exception as e:
        logger.error(f"Error generating devops configuration: {e}")
        raise HTTPException(status_code=500, detail=f"Generation failed: {str(e)}")

@router.post("/deploy", response_model=DeployToServerResponse)
def deploy_to_server(payload: DeployToServerRequest, db: Session = Depends(get_db)):
    """Uploads the generated configuration files directly to a selected server via SFTP and optionally spins up Docker Compose."""
    try:
        return deploy_bundle_to_remote_server(payload, db)
    except Exception as e:
        logger.error(f"Error deploying devops bundle: {e}")
        raise HTTPException(status_code=500, detail=f"Deployment failed: {str(e)}")
