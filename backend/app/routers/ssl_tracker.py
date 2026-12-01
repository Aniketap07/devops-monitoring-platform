import ssl
import socket
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List

from app.database import get_db
from app.models.server import Server
from app.models.next_features import SSLCertificate
from app.schemas.next_features import SSLCertCheckRequest, SSLCertResponse
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.audit_service import log_action
from app.config import settings
from app.dependencies.auth import require_permission

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/ssl",
    tags=["SSL Expiry Tracker"],
    dependencies=[Depends(require_permission("network", "read_only"))]
)

def inspect_remote_ssl(domain: str, port: int = 443) -> dict:
    """Uses Python ssl and cryptography to inspect live certificate expiration robustly."""
    clean_domain = domain.strip().replace("https://", "").replace("http://", "").split("/")[0]
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE

    with socket.create_connection((clean_domain, port), timeout=6) as sock:
        with ctx.wrap_socket(sock, server_hostname=clean_domain) as ssock:
            der = ssock.getpeercert(binary_form=True)

    if not der:
        raise ValueError(f"No SSL certificate returned by host {clean_domain}:{port}")

    from cryptography import x509
    cert = x509.load_der_x509_certificate(der)

    try:
        not_after = cert.not_valid_after_utc
        not_before = cert.not_valid_before_utc
    except AttributeError:
        not_after = cert.not_valid_after.replace(tzinfo=timezone.utc)
        not_before = cert.not_valid_before.replace(tzinfo=timezone.utc)

    now = datetime.now(timezone.utc)
    days_left = (not_after - now).days

    # Extract human-readable issuer
    issuer_parts = [attr.value for attr in cert.issuer if hasattr(attr, 'value')]
    issuer_name = str(issuer_parts[-1]) if issuer_parts else "Unknown"

    # Extract subject
    subject_parts = [attr.value for attr in cert.subject if hasattr(attr, 'value')]
    subject_name = str(subject_parts[-1]) if subject_parts else clean_domain

    status_str = "valid"
    if days_left <= 0:
        status_str = "expired"
    elif days_left <= 15:
        status_str = "warning"

    return {
        "domain": clean_domain,
        "port": port,
        "issuer": issuer_name,
        "subject": subject_name,
        "valid_from": not_before.replace(tzinfo=None),
        "valid_to": not_after.replace(tzinfo=None),
        "days_remaining": max(0, days_left),
        "status": status_str,
        "error_message": None
    }

@router.get("", response_model=List[SSLCertResponse])
def list_ssl_certificates(db: Session = Depends(get_db)):
    """Lists all tracked SSL certificates."""
    return db.query(SSLCertificate).order_by(SSLCertificate.days_remaining.asc()).all()

@router.post("/check", response_model=SSLCertResponse)
def check_or_add_ssl_certificate(
    payload: SSLCertCheckRequest,
    db: Session = Depends(get_db)
):
    """Inspects a domain's SSL certificate and saves it to the tracking database."""
    clean_domain = payload.domain.strip().replace("https://", "").replace("http://", "").split("/")[0]
    try:
        data = inspect_remote_ssl(clean_domain, payload.port)
        cert = db.query(SSLCertificate).filter(
            SSLCertificate.domain == clean_domain,
            SSLCertificate.port == payload.port
        ).first()

        if not cert:
            cert = SSLCertificate(
                server_id=payload.server_id,
                domain=clean_domain,
                port=payload.port
            )
            db.add(cert)

        cert.issuer = data["issuer"]
        cert.subject = data["subject"]
        cert.valid_from = data["valid_from"]
        cert.valid_to = data["valid_to"]
        cert.days_remaining = data["days_remaining"]
        cert.status = data["status"]
        cert.error_message = None
        cert.last_checked_at = datetime.utcnow()

        db.commit()
        db.refresh(cert)
        return cert
    except Exception as e:
        logger.warning(f"SSL check failed for {clean_domain}: {e}")
        # Save or update with error status
        cert = db.query(SSLCertificate).filter(
            SSLCertificate.domain == clean_domain,
            SSLCertificate.port == payload.port
        ).first()
        if not cert:
            cert = SSLCertificate(
                server_id=payload.server_id,
                domain=clean_domain,
                port=payload.port,
                status="error",
                error_message=str(e),
                days_remaining=0
            )
            db.add(cert)
        else:
            cert.status = "error"
            cert.error_message = str(e)
            cert.last_checked_at = datetime.utcnow()

        db.commit()
        db.refresh(cert)
        return cert

@router.delete("/{id}")
def delete_ssl_certificate(id: int, db: Session = Depends(get_db)):
    """Deletes a tracked SSL certificate."""
    cert = db.query(SSLCertificate).filter(SSLCertificate.id == id).first()
    if not cert:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Certificate not found")
    db.delete(cert)
    db.commit()
    return {"success": True, "message": "SSL certificate removed from tracking."}

@router.post("/{server_id}/certbot-renew")
def run_certbot_renew(server_id: int, dry_run: bool = True, db: Session = Depends(get_db)):
    """Executes certbot renew on the server via SSH."""
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Server not found")

    ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential) if server.encrypted_credential else None
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        flag = "--dry-run" if dry_run else ""
        cmd = f"sudo -n certbot renew {flag}"
        stdin, stdout, stderr = client.exec_command(cmd, timeout=30)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()

        log_action(
            db,
            action="SSL_CERTBOT_RENEW",
            resource_type="server",
            resource_id=str(server.id),
            details=f"Certbot renew {'(dry run)' if dry_run else ''} on {server.name}"
        )

        return {"exit_code": code, "output": (out + "\n" + err).strip()}
    finally:
        client.close()
