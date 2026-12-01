from app.dependencies.auth import require_permission
import time
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.schemas.next_features import CronJob, CrontabResponse, CronJobCreateRequest, CronRunNowResponse
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Crontab Manager"], dependencies=[Depends(require_permission("servers", "read_only"))])

def _exec_cmd(server: Server, cmd: str) -> tuple[int, str, str]:
    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)
    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        stdin, stdout, stderr = client.exec_command(cmd, timeout=12)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()
        return code, out, err
    finally:
        client.close()

def _human_schedule(m: str, h: str, dom: str, mon: str, dow: str) -> str:
    if m == "*" and h == "*" and dom == "*" and mon == "*" and dow == "*":
        return "Every minute"
    if m.startswith("*/"):
        return f"Every {m[2:]} minutes"
    if m == "0" and h == "*" and dom == "*" and mon == "*" and dow == "*":
        return "Hourly at minute 0"
    if m == "0" and h == "0" and dom == "*" and mon == "*" and dow == "*":
        return "Daily at midnight (00:00)"
    if m.isdigit() and h.isdigit() and dom == "*" and mon == "*" and dow == "*":
        return f"Daily at {h.zfill(2)}:{m.zfill(2)}"
    if dow in ("0", "7") and dom == "*" and mon == "*":
        return f"Weekly on Sunday at {h.zfill(2)}:{m.zfill(2)}"
    return f"Custom schedule ({m} {h} {dom} {mon} {dow})"

@router.get("/{id}/cron", response_model=CrontabResponse)
def list_cron_jobs(id: int, db: Session = Depends(get_db)):
    """Lists scheduled cron jobs on the server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    if server.ip_address in ("127.0.0.1", "localhost"):
        return CrontabResponse(
            server_id=server.id,
            server_name=server.name,
            jobs=[
                CronJob(
                    id=1,
                    minute="0",
                    hour="2",
                    day_of_month="*",
                    month="*",
                    day_of_week="*",
                    command="/usr/bin/docker system prune -f",
                    raw_line="0 2 * * * /usr/bin/docker system prune -f",
                    is_disabled=False,
                    human_schedule="Daily at 02:00"
                )
            ]
        )

    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    code, out, _ = _exec_cmd(server, "crontab -l 2>/dev/null || true")
    jobs: List[CronJob] = []
    job_counter = 1

    for line in out.strip().splitlines():
        trimmed = line.strip()
        if not trimmed or (trimmed.startswith("#") and not any(c.isdigit() for c in trimmed)):
            continue

        is_disabled = trimmed.startswith("#")
        clean_line = trimmed.lstrip("#").strip()
        parts = clean_line.split(None, 5)

        if len(parts) >= 6:
            m, h, dom, mon, dow = parts[0], parts[1], parts[2], parts[3], parts[4]
            cmd = parts[5]
            jobs.append(CronJob(
                id=job_counter,
                minute=m,
                hour=h,
                day_of_month=dom,
                month=mon,
                day_of_week=dow,
                command=cmd,
                raw_line=trimmed,
                is_disabled=is_disabled,
                human_schedule=_human_schedule(m, h, dom, mon, dow)
            ))
            job_counter += 1

    return CrontabResponse(
        server_id=server.id,
        server_name=server.name,
        jobs=jobs
    )

@router.post("/{id}/cron")
def create_cron_job(
    id: int,
    payload: CronJobCreateRequest,
    db: Session = Depends(get_db)
):
    """Appends a new scheduled cron job to the server crontab."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    new_line = f"{payload.minute} {payload.hour} {payload.day_of_month} {payload.month} {payload.day_of_week} {payload.command.strip()}"
    cmd = f'(crontab -l 2>/dev/null; echo "{new_line}") | crontab -'

    code, out, err = _exec_cmd(server, cmd)
    if code != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Failed to install cron job")

    log_action(
        db,
        action="CRON_JOB_ADD",
        resource_type="server",
        resource_id=str(server.id),
        details=f"Added cron job '{new_line}' on {server.name}"
    )

    return {"success": True, "message": f"Cron job '{new_line}' successfully created."}

@router.delete("/{id}/cron/{job_id}")
def delete_cron_job(
    id: int,
    job_id: int,
    raw_line: str,
    db: Session = Depends(get_db)
):
    """Removes a cron job by exact line match."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    escaped_line = raw_line.replace('"', '\\"').replace('$', '\\$')
    cmd = f'crontab -l | grep -F -v "{escaped_line}" | crontab -'

    code, out, err = _exec_cmd(server, cmd)
    if code != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Failed to delete cron job")

    log_action(
        db,
        action="CRON_JOB_DELETE",
        resource_type="server",
        resource_id=str(server.id),
        details=f"Removed cron job from {server.name}"
    )

    return {"success": True, "message": "Cron job removed."}

@router.post("/{id}/cron/run-now", response_model=CronRunNowResponse)
def test_run_cron_command(
    id: int,
    command: str,
    db: Session = Depends(get_db)
):
    """Executes a cron command immediately to test output and exit code."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    t0 = time.time()
    code, out, err = _exec_cmd(server, command.strip())
    dur_ms = int((time.time() - t0) * 1000)

    combined = (out + "\n" + err).strip() if err else out.strip()
    return CronRunNowResponse(
        exit_code=code,
        output=combined or "(Command completed with no output)",
        duration_ms=dur_ms
    )
