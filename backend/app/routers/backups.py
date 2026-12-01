from app.dependencies.auth import require_permission
import os
import re
import time
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.models.next_features import BackupRecord
from app.schemas.next_features import CreateBackupRequest, BackupRecordResponse
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["Backup Manager"], dependencies=[Depends(require_permission("servers", "read_only"))])

def _exec_cmd(server: Server, cmd: str) -> tuple[int, str, str]:
    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)
    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        stdin, stdout, stderr = client.exec_command(cmd, timeout=60)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()
        return code, out, err
    finally:
        client.close()

@router.get("/{id}/backups", response_model=List[BackupRecordResponse])
def list_server_backups(id: int, db: Session = Depends(get_db)):
    """Lists past backup archives for the server."""
    return db.query(BackupRecord).filter(BackupRecord.server_id == id).order_by(BackupRecord.created_at.desc()).all()

@router.post("/{id}/backups", response_model=BackupRecordResponse)
def create_server_backup(
    id: int,
    payload: CreateBackupRequest,
    db: Session = Depends(get_db)
):
    """Creates a compressed .tar.gz archive of the target directory on the remote server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    clean_name = re.sub(r'[^a-zA-Z0-9_\-]', '_', payload.name.strip()) or "backup"
    timestamp_str = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    archive_name = f"{clean_name}_{timestamp_str}.tar.gz"
    backup_dir = "/var/backups/devopshub"
    dest_path = f"{backup_dir}/{archive_name}"

    if server.ip_address in ("127.0.0.1", "localhost"):
        # Localhost mock entry
        record = BackupRecord(
            server_id=server.id,
            server_name=server.name,
            name=payload.name,
            backup_type=payload.backup_type,
            source_path=payload.source_path,
            archive_path=dest_path,
            size_bytes=1048576,
            created_at=datetime.utcnow()
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record

    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    # Ensure /var/backups/devopshub exists and create tar.gz
    clean_src = payload.source_path.strip()
    cmd = (
        f"sudo -n mkdir -p '{backup_dir}' && "
        f"sudo -n tar -czf '{dest_path}' '{clean_src}' && "
        f"sudo -n stat -c %s '{dest_path}'"
    )

    code, out, err = _exec_cmd(server, cmd)
    if code != 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err or out or "Backup archive creation failed")

    size_bytes = 0
    for line in out.strip().splitlines():
        if line.strip().isdigit():
            size_bytes = int(line.strip())

    record = BackupRecord(
        server_id=server.id,
        server_name=server.name,
        name=payload.name,
        backup_type=payload.backup_type,
        source_path=clean_src,
        archive_path=dest_path,
        size_bytes=size_bytes,
        created_at=datetime.utcnow()
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    log_action(
        db,
        action="BACKUP_CREATE",
        resource_type="server",
        resource_id=str(server.id),
        details=f"Created backup '{record.name}' ({size_bytes} bytes) for {server.name}"
    )

    return record

@router.delete("/{id}/backups/{backup_id}")
def delete_server_backup(
    id: int,
    backup_id: int,
    db: Session = Depends(get_db)
):
    """Deletes a backup archive from the server and database."""
    record = db.query(BackupRecord).filter(
        BackupRecord.id == backup_id,
        BackupRecord.server_id == id
    ).first()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Backup record not found")

    server = db.query(Server).filter(Server.id == id).first()
    if server and server.ip_address not in ("127.0.0.1", "localhost") and server.encrypted_credential:
        _exec_cmd(server, f"sudo -n rm -f '{record.archive_path}'")

    db.delete(record)
    db.commit()

    log_action(
        db,
        action="BACKUP_DELETE",
        resource_type="server",
        resource_id=str(id),
        details=f"Deleted backup archive {record.archive_path}"
    )

    return {"success": True, "message": "Backup record and archive deleted."}
