import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.ansible import AnsiblePlaybook, AnsibleJob
from app.schemas.ansible import (
    PlaybookCreateInput,
    PlaybookUpdateInput,
    PlaybookResponse,
    PlaybookRunRequest,
    AdHocRunRequest,
    AdHocRunResponse,
    AnsibleJobResponse,
    AnsibleStatsResponse
)
from app.services.ansible_service import (
    seed_builtin_playbooks,
    generate_dynamic_inventory,
    execute_playbook_job,
    execute_adhoc_command,
    get_fleet_stats
)
from app.dependencies.auth import require_permission
from app.models.user import User

logger = logging.getLogger("devopshub.ansible_router")
router = APIRouter(
    prefix="/ansible",
    tags=["Ansible Automation & Management"],
    dependencies=[Depends(require_permission("ansible", "read_only"))]
)

@router.get("/playbooks", response_model=List[PlaybookResponse])
def get_playbooks(db: Session = Depends(get_db)):
    """Lists all available Ansible playbooks. Auto-seeds defaults on first call."""
    seed_builtin_playbooks(db)
    return db.query(AnsiblePlaybook).order_by(AnsiblePlaybook.id.asc()).all()

@router.post("/playbooks", response_model=PlaybookResponse)
def create_playbook(
    payload: PlaybookCreateInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("ansible", "read_write"))
):
    """Creates a new custom Ansible YAML playbook."""
    pb = AnsiblePlaybook(
        name=payload.name,
        description=payload.description,
        category=payload.category,
        yaml_content=payload.yaml_content,
        variables=payload.variables or "{}",
        is_builtin=False
    )
    db.add(pb)
    db.commit()
    db.refresh(pb)
    return pb

@router.put("/playbooks/{id}", response_model=PlaybookResponse)
def update_playbook(
    id: int,
    payload: PlaybookUpdateInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("ansible", "read_write"))
):
    """Updates an existing playbook's YAML content, name or variables."""
    pb = db.query(AnsiblePlaybook).filter(AnsiblePlaybook.id == id).first()
    if not pb:
        raise HTTPException(status_code=404, detail="Playbook not found")

    if payload.name is not None: pb.name = payload.name
    if payload.description is not None: pb.description = payload.description
    if payload.category is not None: pb.category = payload.category
    if payload.yaml_content is not None: pb.yaml_content = payload.yaml_content
    if payload.variables is not None: pb.variables = payload.variables

    db.commit()
    db.refresh(pb)
    return pb

@router.delete("/playbooks/{id}")
def delete_playbook(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("ansible", "read_write"))
):
    """Deletes a playbook."""
    pb = db.query(AnsiblePlaybook).filter(AnsiblePlaybook.id == id).first()
    if not pb:
        raise HTTPException(status_code=404, detail="Playbook not found")
    db.delete(pb)
    db.commit()
    return {"success": True, "message": f"Playbook '{pb.name}' deleted."}

@router.get("/inventory")
def get_inventory(db: Session = Depends(get_db)):
    """Generates the dynamic Ansible INI inventory from all registered DevOpsHub servers."""
    raw_ini = generate_dynamic_inventory(db)
    return {"inventory": raw_ini}

@router.post("/run", response_model=AnsibleJobResponse)
def run_playbook(
    payload: PlaybookRunRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("ansible", "execute"))
):
    """Launches an Ansible playbook execution job against target servers."""
    try:
        job = execute_playbook_job(db, payload)
        return job
    except Exception as e:
        logger.error(f"Error executing playbook: {e}")
        raise HTTPException(status_code=500, detail=f"Playbook execution failed: {str(e)}")

@router.post("/adhoc", response_model=AdHocRunResponse)
def run_adhoc(
    payload: AdHocRunRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("ansible", "execute"))
):
    """Executes a standalone Ansible ad-hoc module command (e.g. ping, command, service)."""
    try:
        return execute_adhoc_command(db, payload)
    except Exception as e:
        logger.error(f"Error executing adhoc command: {e}")
        raise HTTPException(status_code=500, detail=f"Ad-hoc command failed: {str(e)}")

@router.get("/jobs", response_model=List[AnsibleJobResponse])
def list_jobs(limit: int = 50, db: Session = Depends(get_db)):
    """Lists past and running Ansible playbook execution jobs with their task metrics."""
    return db.query(AnsibleJob).order_by(AnsibleJob.id.desc()).limit(limit).all()

@router.get("/jobs/{id}", response_model=AnsibleJobResponse)
def get_job(id: int, db: Session = Depends(get_db)):
    """Retrieves detailed log output and task breakdown of a specific Ansible job."""
    job = db.query(AnsibleJob).filter(AnsibleJob.id == id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Ansible job not found")
    return job

@router.get("/stats", response_model=AnsibleStatsResponse)
def get_stats(db: Session = Depends(get_db)):
    """Returns fleet-wide Ansible execution metrics and managed host statistics."""
    return get_fleet_stats(db)
