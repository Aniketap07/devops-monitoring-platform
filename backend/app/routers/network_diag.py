from app.dependencies.auth import require_permission
import time
import re
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.server_extended import DiagnosticRunRequest, DiagnosticRunResponse
from app.services.ssh_client import get_ssh_client

logger = logging.getLogger("devopshub.diagnostics")
router = APIRouter(prefix="/servers", tags=["Network Diagnostics"], dependencies=[Depends(require_permission("network", "read_only"))])

@router.post("/{id}/diagnostics/run", response_model=DiagnosticRunResponse)
def run_network_diagnostic(id: int, payload: DiagnosticRunRequest, db: Session = Depends(get_db)):
    """Runs a network diagnostic tool (Ping, DNS Lookup, Traceroute, Curl) from the remote server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    # Sanitize target to prevent injection
    target = payload.target.strip()
    if not re.match(r"^[a-zA-Z0-9\.\-\:\/]+$", target):
        raise HTTPException(status_code=400, detail="Invalid characters in target domain or IP.")

    diag_type = payload.diag_type.lower()
    start_time = time.perf_counter()

    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        count = min(10, max(1, payload.count))
        if diag_type == "ping":
            cmd = f"ping -c {count} -W 2 {target} 2>&1"
        elif diag_type == "dns":
            cmd = f"dig +noall +answer {target} 2>&1 || nslookup {target} 2>&1"
        elif diag_type == "traceroute":
            cmd = f"traceroute -m 15 -w 2 {target} 2>&1 || tracepath -m 15 {target} 2>&1"
        elif diag_type == "curl":
            cmd = f"curl -sSL -I -m 8 {target} 2>&1"
        else:
            raise HTTPException(status_code=400, detail="Unsupported diagnostic type.")

        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=20)
        out = stdout.read().decode("utf-8", errors="replace")
        exit_code = stdout.channel.recv_exit_status()
        duration_ms = int((time.perf_counter() - start_time) * 1000)

        return DiagnosticRunResponse(
            diag_type=diag_type,
            target=target,
            success=(exit_code == 0),
            output=out or "No output returned by diagnostic command.",
            duration_ms=duration_ms
        )

    except Exception as e:
        logger.error(f"Diagnostic error: {e}")
        return DiagnosticRunResponse(
            diag_type=diag_type,
            target=target,
            success=False,
            output=str(e),
            duration_ms=int((time.perf_counter() - start_time) * 1000)
        )
    finally:
        ssh.close()
