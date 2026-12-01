import json
import logging
from typing import List, Dict
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.cicd_pipeline import CicdPipeline
from app.schemas.cicd import (
    PipelineCreate,
    PipelineUpdate,
    PipelineResponse,
    PipelineStage,
    BranchInfo,
    CicdSummary,
    JenkinsTestRequest,
    JenkinsTestResponse,
    JenkinsDiscoverRequest,
    JenkinsDiscoverResponse,
    BatchImportRequest
)
from app.services.jenkins_service import (
    fetch_pipeline_status,
    test_jenkins_connection,
    discover_jenkins_entities
)
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.cicd_router")
router = APIRouter(
    prefix="/cicd",
    tags=["CI/CD Pipeline Status"],
    dependencies=[Depends(require_permission("pipelines", "read_only"))]
)

def _to_response_schema(p: CicdPipeline) -> PipelineResponse:
    stages: List[PipelineStage] = []
    if p.stages_json:
        try:
            raw = json.loads(p.stages_json)
            for item in raw:
                stages.append(PipelineStage(
                    name=item.get("name", "Stage"),
                    status=item.get("status", "SUCCESS"),
                    duration_ms=item.get("duration_ms", 0)
                ))
        except Exception:
            pass

    branches: List[BranchInfo] = []
    if getattr(p, "branches_json", None):
        try:
            b_raw = json.loads(p.branches_json)
            for item in b_raw:
                branches.append(BranchInfo(
                    name=item.get("name", "master"),
                    status=item.get("status", "UNKNOWN"),
                    last_build_number=item.get("last_build_number"),
                    last_duration_seconds=item.get("last_duration_seconds"),
                    last_build_url=item.get("last_build_url"),
                    last_run_at=item.get("last_run_at"),
                    is_primary=bool(item.get("is_primary"))
                ))
        except Exception:
            pass

    org = getattr(p, "organization", None)
    if not org and p.job_name:
        org = p.job_name.split('/')[0].strip() if '/' in p.job_name else "Root / Standalone"

    return PipelineResponse(
        id=p.id,
        name=p.name,
        jenkins_url=p.jenkins_url,
        job_name=p.job_name,
        organization=org,
        username=p.username,
        branch=p.branch or "main",
        status=p.status or "UNKNOWN",
        last_build_number=p.last_build_number,
        last_build_url=p.last_build_url,
        last_duration_seconds=p.last_duration_seconds,
        last_run_at=p.last_run_at,
        git_commit=p.git_commit,
        stages=stages,
        branches=branches,
        health_score=p.health_score,
        error_message=p.error_message,
        is_active=p.is_active,
        created_at=p.created_at,
        updated_at=p.updated_at
    )

@router.get("/pipelines", response_model=List[PipelineResponse])
def get_pipelines(db: Session = Depends(get_db)):
    """Returns all monitored CI/CD pipelines with real-time status and stage results."""
    pipelines = db.query(CicdPipeline).order_by(CicdPipeline.id.asc()).all()
    return [_to_response_schema(p) for p in pipelines]

@router.get("/summary", response_model=CicdSummary)
def get_cicd_summary(db: Session = Depends(get_db)):
    """Aggregates high-level CI/CD metrics for dashboards."""
    pipelines = db.query(CicdPipeline).filter(CicdPipeline.is_active == True).all()
    total = len(pipelines)
    success = sum(1 for p in pipelines if p.status == "SUCCESS")
    building = sum(1 for p in pipelines if p.status == "BUILDING")
    failed = sum(1 for p in pipelines if p.status in ("FAILURE", "FAILED"))
    unstable = sum(1 for p in pipelines if p.status == "UNSTABLE")
    aborted = sum(1 for p in pipelines if p.status == "ABORTED")
    unknown = max(0, total - (success + building + failed + unstable + aborted))

    return CicdSummary(
        total=total,
        success=success,
        building=building,
        failed=failed,
        unstable=unstable,
        aborted=aborted,
        unknown=unknown
    )

@router.post("/test-connection", response_model=JenkinsTestResponse)
def test_connection_endpoint(payload: JenkinsTestRequest):
    """Tests connection to Jenkins server and job without saving to database."""
    return test_jenkins_connection(payload)

@router.post("/pipelines", response_model=PipelineResponse, status_code=status.HTTP_201_CREATED)
def create_pipeline(payload: PipelineCreate, db: Session = Depends(get_db)):
    """Registers a new Jenkins CI/CD pipeline and polls its initial status."""
    org = payload.organization or (payload.job_name.split('/')[0].strip() if '/' in payload.job_name else "Root / Standalone")
    pipeline = CicdPipeline(
        name=payload.name,
        jenkins_url=payload.jenkins_url,
        job_name=payload.job_name,
        organization=org,
        username=payload.username,
        api_token=payload.api_token,
        branch=payload.branch or "main",
        status="UNKNOWN"
    )
    db.add(pipeline)
    db.commit()
    db.refresh(pipeline)

    # Immediately poll status
    try:
        fetch_pipeline_status(pipeline, db=db)
    except Exception as e:
        logger.warning(f"Initial status poll failed for {pipeline.name}: {e}")

    return _to_response_schema(pipeline)

@router.get("/pipelines/{id}", response_model=PipelineResponse)
def get_pipeline(id: int, db: Session = Depends(get_db)):
    pipeline = db.query(CicdPipeline).filter(CicdPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    return _to_response_schema(pipeline)

@router.put("/pipelines/{id}", response_model=PipelineResponse)
def update_pipeline(id: int, payload: PipelineUpdate, db: Session = Depends(get_db)):
    pipeline = db.query(CicdPipeline).filter(CicdPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")

    if payload.name is not None:
        pipeline.name = payload.name
    if payload.jenkins_url is not None:
        pipeline.jenkins_url = payload.jenkins_url
    if payload.job_name is not None:
        pipeline.job_name = payload.job_name
    if payload.username is not None:
        pipeline.username = payload.username
    if payload.api_token is not None:
        pipeline.api_token = payload.api_token
    if payload.branch is not None:
        pipeline.branch = payload.branch
    if payload.is_active is not None:
        pipeline.is_active = payload.is_active

    db.commit()
    db.refresh(pipeline)

    # Re-poll status
    try:
        fetch_pipeline_status(pipeline, db=db)
    except Exception:
        pass

    return _to_response_schema(pipeline)

@router.delete("/pipelines/{id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pipeline(id: int, db: Session = Depends(get_db)):
    pipeline = db.query(CicdPipeline).filter(CicdPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    db.delete(pipeline)
    db.commit()
    return None

@router.delete("/organizations/{org_name:path}", status_code=status.HTTP_200_OK)
def delete_organization_pipelines(org_name: str, db: Session = Depends(get_db)):
    """Removes all pipelines belonging to the specified organization from monitoring."""
    from urllib.parse import unquote
    clean_org = unquote(org_name).strip()
    
    pipelines = db.query(CicdPipeline).all()
    to_delete = []
    for p in pipelines:
        p_org = (p.organization or "").strip()
        p_folder = p.job_name.split('/')[0].strip() if '/' in p.job_name else ""
        if (p_org.lower() == clean_org.lower() or 
            p_folder.lower() == clean_org.lower() or 
            p_org.replace('_', ' ').lower() == clean_org.replace('_', ' ').lower()):
            to_delete.append(p)
            
    deleted_count = len(to_delete)
    for p in to_delete:
        db.delete(p)
    db.commit()
    return {"success": True, "deleted_count": deleted_count, "organization": clean_org}

@router.post("/pipelines/{id}/refresh", response_model=PipelineResponse)
def refresh_pipeline(id: int, db: Session = Depends(get_db)):
    """Forces an immediate live poll against Jenkins for the specified pipeline."""
    pipeline = db.query(CicdPipeline).filter(CicdPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")

    fetch_pipeline_status(pipeline, db=db)
    return _to_response_schema(pipeline)

@router.post("/pipelines/refresh-all", response_model=List[PipelineResponse])
def refresh_all_pipelines(db: Session = Depends(get_db)):
    """Polls live status for all active Jenkins pipelines."""
    pipelines = db.query(CicdPipeline).filter(CicdPipeline.is_active == True).all()
    results = []
    for p in pipelines:
        try:
            fetch_pipeline_status(p, db=db)
        except Exception as e:
            logger.warning(f"Error refreshing {p.name}: {e}")
        results.append(_to_response_schema(p))
    return results

@router.post("/discover", response_model=JenkinsDiscoverResponse)
def discover_jenkins(payload: JenkinsDiscoverRequest):
    """Scans Jenkins server for organizations, folders, and child multibranch repositories."""
    return discover_jenkins_entities(payload)

@router.post("/batch-import", response_model=List[PipelineResponse])
def batch_import_pipelines(payload: BatchImportRequest, db: Session = Depends(get_db)):
    """Creates multiple pipelines from discovered organization repositories at once."""
    created = []
    for item in payload.pipelines:
        # Check if already exists by job_name and jenkins_url
        existing = db.query(CicdPipeline).filter(
            CicdPipeline.job_name == item.job_name,
            CicdPipeline.jenkins_url == item.jenkins_url
        ).first()

        org = item.organization or (item.job_name.split('/')[0].strip() if '/' in item.job_name else "Root / Standalone")
        if existing:
            # Update credentials/branch if changed
            existing.username = item.username or payload.username
            existing.api_token = item.api_token or payload.api_token
            existing.branch = item.branch or existing.branch
            if not existing.organization or existing.organization == "Root / Standalone":
                existing.organization = org
            pipeline = existing
        else:
            pipeline = CicdPipeline(
                name=item.name,
                jenkins_url=payload.jenkins_url,
                job_name=item.job_name,
                organization=org,
                username=item.username or payload.username,
                api_token=item.api_token or payload.api_token,
                branch=item.branch or "master",
                status="UNKNOWN"
            )
            db.add(pipeline)
            db.commit()
            db.refresh(pipeline)

        try:
            fetch_pipeline_status(pipeline, db=db)
        except Exception as e:
            logger.warning(f"Error during batch import status poll for {pipeline.name}: {e}")

        created.append(_to_response_schema(pipeline))

    return created

@router.post("/pipelines/{id}/switch-branch", response_model=PipelineResponse)
def switch_pipeline_branch(id: int, payload: Dict[str, str], db: Session = Depends(get_db)):
    """Switches the monitored branch for a multibranch pipeline and immediately updates its build stats."""
    pipeline = db.query(CicdPipeline).filter(CicdPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=404, detail="Pipeline not found")
    new_branch = payload.get("branch")
    if new_branch:
        pipeline.branch = new_branch
        db.commit()
    fetch_pipeline_status(pipeline, db=db)
    return _to_response_schema(pipeline)

