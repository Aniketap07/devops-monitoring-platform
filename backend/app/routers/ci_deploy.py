import secrets
import time
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.models.next_features import DeployPipeline
from app.schemas.next_features import DeployPipelineCreate, DeployPipelineResponse, DeployRunResponse
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings
from app.dependencies.auth import require_permission

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/deploy",
    tags=["CI/CD Pipelines"],
    dependencies=[Depends(require_permission("pipelines", "read_only"))]
)

def _execute_pipeline_run(pipeline: DeployPipeline, server: Server, db: Session) -> DeployRunResponse:
    t0 = time.time()
    pipeline.last_status = "running"
    db.commit()

    if server.ip_address in ("127.0.0.1", "localhost"):
        # Local simulation
        duration_ms = 450
        pipeline.last_status = "success"
        pipeline.last_deployed_at = datetime.utcnow()
        pipeline.last_log = f"[Local CI/CD Execution]\nScript: {pipeline.deploy_script}\nStatus: Success\nTarget: {pipeline.target_dir}"
        db.commit()
        return DeployRunResponse(success=True, exit_code=0, log=pipeline.last_log, duration_ms=duration_ms)

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        # Prepare execution script
        cmd = f"mkdir -p '{pipeline.target_dir}' && cd '{pipeline.target_dir}' && {pipeline.deploy_script}"
        stdin, stdout, stderr = client.exec_command(cmd, timeout=90)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()
        duration_ms = int((time.time() - t0) * 1000)

        combined_log = (out + "\n" + err).strip() if err else out.strip()
        success = code == 0

        pipeline.last_status = "success" if success else "failed"
        pipeline.last_deployed_at = datetime.utcnow()
        pipeline.last_log = combined_log
        db.commit()

        log_action(
            db,
            action="PIPELINE_RUN",
            resource_type="pipeline",
            resource_id=str(pipeline.id),
            details=f"Pipeline '{pipeline.name}' on {server.name} ({'SUCCESS' if success else 'FAILED'})"
        )

        return DeployRunResponse(
            success=success,
            exit_code=code,
            log=combined_log,
            duration_ms=duration_ms
        )
    except Exception as e:
        duration_ms = int((time.time() - t0) * 1000)
        pipeline.last_status = "failed"
        pipeline.last_deployed_at = datetime.utcnow()
        pipeline.last_log = f"Execution error: {str(e)}"
        db.commit()
        return DeployRunResponse(
            success=False,
            exit_code=-1,
            log=str(e),
            duration_ms=duration_ms
        )
    finally:
        client.close()

@router.get("/pipelines", response_model=List[DeployPipelineResponse])
def list_pipelines(db: Session = Depends(get_db)):
    """Lists all configured deployment pipelines."""
    return db.query(DeployPipeline).order_by(DeployPipeline.created_at.desc()).all()

@router.post("/pipelines", response_model=DeployPipelineResponse)
def create_pipeline(payload: DeployPipelineCreate, db: Session = Depends(get_db)):
    """Creates a new CI/CD deployment pipeline with a unique webhook token."""
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target server not found")

    token = secrets.token_urlsafe(24)
    pipeline = DeployPipeline(
        server_id=payload.server_id,
        name=payload.name.strip(),
        repo_url=payload.repo_url.strip(),
        branch=payload.branch.strip() or "main",
        target_dir=payload.target_dir.strip() or "/var/www/app",
        deploy_script=payload.deploy_script.strip(),
        webhook_token=token
    )
    db.add(pipeline)
    db.commit()
    db.refresh(pipeline)

    log_action(
        db,
        action="PIPELINE_CREATE",
        resource_type="pipeline",
        resource_id=str(pipeline.id),
        details=f"Created pipeline '{pipeline.name}' for {server.name}"
    )

    return pipeline

@router.post("/pipelines/{id}/run", response_model=DeployRunResponse)
def trigger_pipeline_manually(id: int, db: Session = Depends(get_db)):
    """Manually triggers a deployment pipeline immediately."""
    pipeline = db.query(DeployPipeline).filter(DeployPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline not found")

    server = db.query(Server).filter(Server.id == pipeline.server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target server not found")

    return _execute_pipeline_run(pipeline, server, db)

@router.post("/webhook/{token}")
async def handle_git_webhook(token: str, request: Request, db: Session = Depends(get_db)):
    """Webhook endpoint for GitHub/GitLab repository pushes."""
    pipeline = db.query(DeployPipeline).filter(DeployPipeline.webhook_token == token).first()
    if not pipeline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid webhook token")

    server = db.query(Server).filter(Server.id == pipeline.server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    res = _execute_pipeline_run(pipeline, server, db)
    return {
        "status": "success" if res.success else "failed",
        "pipeline": pipeline.name,
        "exit_code": res.exit_code,
        "duration_ms": res.duration_ms
    }

@router.delete("/pipelines/{id}")
def delete_pipeline(id: int, db: Session = Depends(get_db)):
    """Deletes a deployment pipeline."""
    pipeline = db.query(DeployPipeline).filter(DeployPipeline.id == id).first()
    if not pipeline:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pipeline not found")
    db.delete(pipeline)
    db.commit()
    return {"success": True, "message": "Pipeline deleted."}
