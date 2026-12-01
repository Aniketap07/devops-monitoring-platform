from app.dependencies.auth import require_permission
import io
import stat
import logging
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from typing import Optional

from app.database import get_db
from app.models.server import Server
from app.schemas.next_features import FileInfo, FileListResponse, FileContentResponse, FileWriteRequest
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/servers", tags=["SFTP File Manager"], dependencies=[Depends(require_permission("servers", "read_only"))])

def _get_sftp_client(server: Server):
    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)
    client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
    sftp = client.open_sftp()
    return client, sftp

@router.get("/{id}/files", response_model=FileListResponse)
def list_directory_files(
    id: int,
    path: str = Query("/home", description="Directory path to inspect"),
    db: Session = Depends(get_db)
):
    """Lists files and directories at path using SFTP."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    if server.ip_address in ("127.0.0.1", "localhost"):
        # Local fallback representation
        return FileListResponse(
            current_path=path,
            parent_path="/",
            files=[
                FileInfo(name="app", path=f"{path}/app", is_dir=True, size=4096, permissions="drwxr-xr-x", modified_at=datetime.utcnow().isoformat()),
                FileInfo(name="docker-compose.yml", path=f"{path}/docker-compose.yml", is_dir=False, size=1024, permissions="-rw-r--r--", modified_at=datetime.utcnow().isoformat()),
                FileInfo(name=".env", path=f"{path}/.env", is_dir=False, size=256, permissions="-rw-------", modified_at=datetime.utcnow().isoformat())
            ]
        )

    if not server.encrypted_credential:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No credentials configured for server")

    clean_path = path.strip() or f"/home/{server.username}"
    client = None
    try:
        client, sftp = _get_sftp_client(server)
        file_attrs = sftp.listdir_attr(clean_path)

        file_list = []
        for attr in file_attrs:
            is_directory = stat.S_ISDIR(attr.st_mode)
            perm_str = stat.filemode(attr.st_mode)
            mod_time = datetime.fromtimestamp(attr.st_mtime).isoformat() if attr.st_mtime else ""
            item_path = f"{clean_path.rstrip('/')}/{attr.filename}"

            file_list.append(FileInfo(
                name=attr.filename,
                path=item_path,
                is_dir=is_directory,
                size=attr.st_size or 0,
                permissions=perm_str,
                modified_at=mod_time
            ))

        # Sort: directories first, then alphabetically
        file_list.sort(key=lambda x: (not x.is_dir, x.name.lower()))

        # Determine parent path
        parent = clean_path.rsplit('/', 1)[0] or "/" if clean_path != "/" else None

        return FileListResponse(
            current_path=clean_path,
            parent_path=parent,
            files=file_list
        )
    except Exception as e:
        logger.error(f"SFTP listdir failed on {server.name} ({clean_path}): {e}")
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Cannot read directory: {str(e)}")
    finally:
        if client:
            client.close()

@router.get("/{id}/files/read", response_model=FileContentResponse)
def read_file_content(
    id: int,
    path: str = Query(..., description="File path to read"),
    max_bytes: int = Query(500000, description="Max bytes to read (default 500KB)"),
    db: Session = Depends(get_db)
):
    """Reads the text content of a file over SFTP for the in-browser code editor."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    if server.ip_address in ("127.0.0.1", "localhost"):
        return FileContentResponse(path=path, content="# Sample Localhost File\nPORT=8000\nDEBUG=True\n", size=42)

    client = None
    try:
        client, sftp = _get_sftp_client(server)
        stat_info = sftp.stat(path)
        if stat.S_ISDIR(stat_info.st_mode):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected path is a directory, not a file.")

        with sftp.open(path, "rb") as f:
            data = f.read(max_bytes)
            is_truncated = stat_info.st_size > max_bytes
            content = data.decode("utf-8", errors="replace")

        return FileContentResponse(
            path=path,
            content=content,
            size=stat_info.st_size,
            is_truncated=is_truncated
        )
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Cannot read file: {str(e)}")
    finally:
        if client:
            client.close()

@router.post("/{id}/files/write")
def write_file_content(
    id: int,
    payload: FileWriteRequest,
    db: Session = Depends(get_db)
):
    """Saves updated file content back to the server over SFTP."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    client = None
    try:
        client, sftp = _get_sftp_client(server)
        encoded_content = payload.content.encode("utf-8")
        with sftp.open(payload.path, "wb") as f:
            f.write(encoded_content)

        log_action(
            db,
            action="SFTP_FILE_WRITE",
            resource_type="server",
            resource_id=str(server.id),
            details=f"Edited file '{payload.path}' ({len(encoded_content)} bytes) on {server.name}"
        )

        return {"success": True, "message": f"File '{payload.path}' saved successfully ({len(encoded_content)} bytes)."}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Failed to write file: {str(e)}")
    finally:
        if client:
            client.close()

@router.get("/{id}/files/download")
def download_server_file(
    id: int,
    path: str = Query(..., description="File path to download"),
    db: Session = Depends(get_db)
):
    """Downloads a file directly from the remote server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    client, sftp = _get_sftp_client(server)
    try:
        mem_file = io.BytesIO()
        sftp.getfo(path, mem_file)
        mem_file.seek(0)
        filename = path.rsplit("/", 1)[-1] or "download.bin"

        return StreamingResponse(
            mem_file,
            media_type="application/octet-stream",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'}
        )
    finally:
        client.close()
