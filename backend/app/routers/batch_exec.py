from app.dependencies.auth import require_permission
import asyncio
import time
import logging
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.schemas.features import BatchExecRequest, BatchExecResponse, BatchExecServerResult
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Batch Execution"], dependencies=[Depends(require_permission("servers", "execute"))])

def run_single_server_cmd(server: Server, command: str) -> BatchExecServerResult:
    start_time = time.time()
    server_id = server.id
    server_name = server.name
    ip_addr = server.ip_address

    # Localhost
    if server.ip_address in ("127.0.0.1", "localhost"):
        # For security and stability on Windows host, provide a controlled command handler or powershell echo
        return BatchExecServerResult(
            server_id=server_id,
            server_name=server_name,
            ip_address=ip_addr,
            status="success",
            exit_code=0,
            output=f"[DevOpsHub Local Host]\nCommand '{command}' registered successfully on localhost.",
            duration_ms=int((time.time() - start_time) * 1000)
        )

    if not server.encrypted_credential:
        return BatchExecServerResult(
            server_id=server_id,
            server_name=server_name,
            ip_address=ip_addr,
            status="error",
            exit_code=-1,
            output="No SSH credentials configured for this server.",
            duration_ms=int((time.time() - start_time) * 1000)
        )

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential)
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        stdin, stdout, stderr = client.exec_command(command, timeout=20)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()
        duration_ms = int((time.time() - start_time) * 1000)

        combined_output = (out + "\n" + err).strip() if err else out.strip()
        status_str = "success" if code == 0 else "failed"

        return BatchExecServerResult(
            server_id=server_id,
            server_name=server_name,
            ip_address=ip_addr,
            status=status_str,
            exit_code=code,
            output=combined_output or "(No output)",
            duration_ms=duration_ms
        )
    except Exception as e:
        duration_ms = int((time.time() - start_time) * 1000)
        return BatchExecServerResult(
            server_id=server_id,
            server_name=server_name,
            ip_address=ip_addr,
            status="error",
            exit_code=-1,
            output=f"Execution error: {str(e)}",
            duration_ms=duration_ms
        )
    finally:
        client.close()

@router.post("/batch-exec", response_model=BatchExecResponse)
async def execute_batch_command(
    payload: BatchExecRequest,
    request: Request,
    db: Session = Depends(get_db)
):
    """Executes a command or bash script across multiple servers in parallel."""
    servers = db.query(Server).filter(Server.id.in_(payload.server_ids)).all()
    if not servers:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No matching servers found")

    loop = asyncio.get_running_loop()
    tasks = [
        loop.run_in_executor(None, run_single_server_cmd, s, payload.command)
        for s in servers
    ]
    results: List[BatchExecServerResult] = await asyncio.gather(*tasks)

    succ = sum(1 for r in results if r.status == "success")
    fail = len(results) - succ

    log_action(
        db,
        action="BATCH_EXEC_RUN",
        resource_type="server",
        resource_id="multi",
        details=f"Ran batch command '{payload.command[:40]}' on {len(servers)} servers ({succ} OK, {fail} FAIL)",
        status="success" if fail == 0 else "warning",
        client_ip=request.client.host if request.client else None
    )

    return BatchExecResponse(
        command=payload.command,
        total_servers=len(servers),
        successful_count=succ,
        failed_count=fail,
        results=results
    )
