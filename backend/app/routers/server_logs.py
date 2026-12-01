from app.dependencies.auth import require_permission
import logging
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
import re

from app.database import get_db
from app.models.server import Server
from app.schemas.features import ServerLogResponse
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Logs"], dependencies=[Depends(require_permission("servers", "read_only"))])

@router.get("/{id}/logs", response_model=ServerLogResponse)
def read_server_log_file(
    id: int,
    file_path: str = Query("/var/log/syslog", description="Absolute path of log file on remote server"),
    lines: int = Query(100, ge=1, le=1000, description="Number of tail lines to retrieve"),
    db: Session = Depends(get_db)
):
    """Retrieves tail lines of any log or configuration file on the server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    # Sanitize file path (prevent command injection)
    clean_path = file_path.strip()
    if not re.match(r"^/[a-zA-Z0-9_\-\./]+$", clean_path):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid characters in file path")

    # Localhost
    if server.ip_address in ("127.0.0.1", "localhost"):
        return ServerLogResponse(
            server_id=server.id,
            server_name=server.name,
            file_path=clean_path,
            lines_returned=1,
            content=f"[DevOpsHub Localhost Telemetry]\nSystem online. Real-time metrics streaming active."
        )

    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential)
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        # Use sudo -n tail
        cmd = f"sudo -n tail -n {lines} '{clean_path}' 2>/dev/null || tail -n {lines} '{clean_path}'"
        stdin, stdout, stderr = client.exec_command(cmd, timeout=10)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")

        content = out if out else (err or f"File '{clean_path}' is empty or does not exist.")
        line_count = len(content.splitlines())

        return ServerLogResponse(
            server_id=server.id,
            server_name=server.name,
            file_path=clean_path,
            lines_returned=line_count,
            content=content
        )
    except Exception as e:
        logger.error(f"Failed to read log {clean_path} on {server.name}: {e}")
        return ServerLogResponse(
            server_id=server.id,
            server_name=server.name,
            file_path=clean_path,
            lines_returned=0,
            content="",
            error=str(e)
        )
    finally:
        client.close()
