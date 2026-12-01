from app.dependencies.auth import require_permission
import re
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.schemas.next_features import FirewallStatusResponse, OpenPort, UfwRule, UfwRuleActionRequest
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Security & Firewall"], dependencies=[Depends(require_permission("servers", "read_only"))])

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

@router.get("/{id}/security", response_model=FirewallStatusResponse)
def get_security_status(id: int, db: Session = Depends(get_db)):
    """Retrieves open listening ports and active UFW firewall rules."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    if server.ip_address in ("127.0.0.1", "localhost"):
        # Localhost security view
        return FirewallStatusResponse(
            server_id=server.id,
            server_name=server.name,
            is_active=True,
            rules=[
                UfwRule(number=1, to_port="8000/tcp", action="ALLOW IN", from_ip="Anywhere"),
                UfwRule(number=2, to_port="5173/tcp", action="ALLOW IN", from_ip="127.0.0.1")
            ],
            open_ports=[
                OpenPort(protocol="tcp", port=8000, bind_address="127.0.0.1", process_name="uvicorn (DevOpsHub)", pid=18228, is_public=False),
                OpenPort(protocol="tcp", port=5173, bind_address="127.0.0.1", process_name="node (Vite)", pid=None, is_public=False),
                OpenPort(protocol="tcp", port=6379, bind_address="0.0.0.0", process_name="docker-proxy (redis)", pid=None, is_public=True),
                OpenPort(protocol="tcp", port=80, bind_address="0.0.0.0", process_name="docker-proxy (nginx)", pid=None, is_public=True)
            ]
        )

    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    # 1. Parse listening ports via `ss -tulpn`
    open_ports: List[OpenPort] = []
    try:
        code, out, _ = _exec_cmd(server, "sudo -n ss -tulpn || ss -tulpn")
        seen_ports = set()
        for line in out.strip().splitlines()[1:]:
            parts = line.split()
            if len(parts) >= 5:
                proto = parts[0].lower()
                local_addr = parts[4]
                # Extract port from local_addr (e.g., 0.0.0.0:22 or [::]:80 or *:6379)
                if ":" in local_addr:
                    ip_part, port_str = local_addr.rsplit(":", 1)
                    if port_str.isdigit():
                        port_num = int(port_str)
                        key = (proto, port_num)
                        if key in seen_ports:
                            continue
                        seen_ports.add(key)

                        is_pub = ip_part in ("0.0.0.0", "::", "*", "")
                        # Try to parse process name
                        proc_name = "unknown"
                        pid = None
                        if len(parts) >= 7:
                            raw_users = parts[6]
                            m = re.search(r'users:\(\("([^"]+)",pid=(\d+)', raw_users)
                            if m:
                                proc_name = m.group(1)
                                pid = int(m.group(2))
                            elif 'users:(("' in raw_users:
                                proc_name = raw_users.split('"')[1]

                        open_ports.append(OpenPort(
                            protocol=proto,
                            port=port_num,
                            bind_address=ip_part or "0.0.0.0",
                            process_name=proc_name,
                            pid=pid,
                            is_public=is_pub
                        ))
        open_ports.sort(key=lambda p: (not p.is_public, p.port))
    except Exception as e:
        logger.warning(f"Failed to query ports on {server.name}: {e}")

    # 2. Parse UFW status & rules
    ufw_active = False
    rules: List[UfwRule] = []
    try:
        code, out, _ = _exec_cmd(server, "sudo -n ufw status numbered")
        if "Status: active" in out:
            ufw_active = True
            for line in out.strip().splitlines():
                m = re.match(r'^\[\s*(\d+)\]\s+(\S+)\s+(ALLOW IN|DENY IN|ALLOW|DENY)\s+(.+)$', line.strip())
                if m:
                    rules.append(UfwRule(
                        number=int(m.group(1)),
                        to_port=m.group(2),
                        action=m.group(3),
                        from_ip=m.group(4).strip()
                    ))
        else:
            ufw_active = False
    except Exception as e:
        logger.warning(f"Failed to query UFW on {server.name}: {e}")

    return FirewallStatusResponse(
        server_id=server.id,
        server_name=server.name,
        is_active=ufw_active,
        rules=rules,
        open_ports=open_ports
    )

@router.post("/{id}/security/ufw/rule")
def manage_ufw_rule(
    id: int,
    payload: UfwRuleActionRequest,
    db: Session = Depends(get_db)
):
    """Adds or deletes a UFW firewall rule."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    act = payload.action.lower().strip()
    port = payload.port.strip()
    proto = payload.proto.strip() if payload.proto else "tcp"

    if act == "allow":
        cmd = f"sudo -n ufw allow {port}/{proto}"
    elif act == "deny":
        cmd = f"sudo -n ufw deny {port}/{proto}"
    elif act == "delete":
        cmd = f"sudo -n ufw delete allow {port}/{proto} 2>/dev/null || sudo -n ufw delete deny {port}/{proto}"
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Action must be allow, deny, or delete.")

    code, out, err = _exec_cmd(server, cmd)
    if code != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Failed to apply firewall rule")

    log_action(
        db,
        action="FIREWALL_RULE_CHANGE",
        resource_type="server",
        resource_id=str(server.id),
        details=f"UFW {act} {port}/{proto} on {server.name}"
    )

    return {"success": True, "message": f"UFW rule updated: {out.strip()}"}

@router.post("/{id}/security/ufw/toggle")
def toggle_ufw(
    id: int,
    enable: bool,
    db: Session = Depends(get_db)
):
    """Enables or disables UFW on the server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    cmd = "sudo -n ufw --force enable" if enable else "sudo -n ufw disable"
    code, out, err = _exec_cmd(server, cmd)
    if code != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Failed to toggle UFW")

    log_action(
        db,
        action="FIREWALL_TOGGLE",
        resource_type="server",
        resource_id=str(server.id),
        details=f"UFW {'enabled' if enable else 'disabled'} on {server.name}"
    )

    return {"success": True, "message": out.strip()}
