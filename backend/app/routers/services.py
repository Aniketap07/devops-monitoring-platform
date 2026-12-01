import logging
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.schemas.features import SystemServicesResponse, SystemService, ServiceActionRequest
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings
from app.dependencies.auth import require_permission
from app.models.user import User

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Services"])

POPULAR_SERVICES = [
    "nginx", "apache2", "docker", "ssh", "sshd", "ufw", "cron",
    "redis", "redis-server", "postgresql", "mysql", "mariadb",
    "systemd-journald", "fail2ban", "supervisor"
]

@router.get("/{id}/services", response_model=SystemServicesResponse)
def list_server_services(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("services", "read_only"))
):
    """Queries systemd services on the server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    services: List[SystemService] = []

    # 1. Localhost
    if server.ip_address in ("127.0.0.1", "localhost"):
        # Local system services overview
        services.append(SystemService(
            name="docker",
            load="loaded",
            active="active",
            sub="running",
            description="Docker Desktop Engine / Daemon"
        ))
        services.append(SystemService(
            name="devopshub-backend",
            load="loaded",
            active="active",
            sub="running",
            description="DevOpsHub Core FastAPI Service"
        ))
        return SystemServicesResponse(server_id=server.id, server_name=server.name, services=services)

    # 2. Remote Linux Server over SSH
    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential)
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        cmd = "systemctl list-units --type=service --no-pager --no-legend"
        stdin, stdout, stderr = client.exec_command(cmd, timeout=10)
        out = stdout.read().decode("utf-8", errors="replace")

        for line in out.strip().splitlines():
            parts = line.strip().split(None, 4)
            if len(parts) >= 4:
                unit_name = parts[0].replace(".service", "")
                load_state = parts[1]
                active_state = parts[2]
                sub_state = parts[3]
                desc = parts[4] if len(parts) > 4 else unit_name
                services.append(SystemService(
                    name=unit_name,
                    load=load_state,
                    active=active_state,
                    sub=sub_state,
                    description=desc
                ))

        # Sort: popular/active services first
        def service_sort_key(s: SystemService):
            is_pop = s.name in POPULAR_SERVICES
            is_active = s.active == "active"
            return (not is_pop, not is_active, s.name)

        services.sort(key=service_sort_key)
        return SystemServicesResponse(server_id=server.id, server_name=server.name, services=services[:100])
    except Exception as e:
        logger.error(f"Failed to query systemd services on {server.name}: {e}")
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Failed to query services: {str(e)}")
    finally:
        client.close()

@router.post("/{id}/services/{service_name}/action")
def control_service(
    id: int,
    service_name: str,
    payload: ServiceActionRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("services", "execute"))
):
    """Executes a systemctl lifecycle action (start, stop, restart, enable, disable) on a service."""
    valid_actions = ["start", "stop", "restart", "enable", "disable"]
    act = payload.action.lower().strip()
    if act not in valid_actions:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid action. Choose from {valid_actions}")

    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    if server.ip_address in ("127.0.0.1", "localhost"):
        return {"success": True, "message": f"Service {service_name} {act} acknowledged for localhost."}

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential)
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        cmd = f"sudo -n systemctl {act} {service_name}"
        stdin, stdout, stderr = client.exec_command(cmd, timeout=15)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()

        success = code == 0
        detail_msg = f"systemctl {act} {service_name} exit code {code}: {out} {err}".strip()

        log_action(
            db,
            action="SERVICE_ACTION",
            resource_type="server",
            resource_id=str(server.id),
            details=f"Service '{service_name}' {act} on {server.name} ({'OK' if success else 'FAIL'})",
            status="success" if success else "failed",
            client_ip=request.client.host if request.client else None
        )

        if not success:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Failed to execute service action")

        return {"success": True, "message": f"Service '{service_name}' successfully {act}ed on {server.name}."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(e))
    finally:
        client.close()
