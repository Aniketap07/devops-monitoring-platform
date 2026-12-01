from sqlalchemy.orm import Session
from app.models.audit_log import AuditLog
from typing import Optional

def log_action(
    db: Session,
    action: str,
    resource_type: str,
    resource_id: Optional[str] = None,
    details: Optional[str] = None,
    status: str = "success",
    client_ip: Optional[str] = None
) -> AuditLog:
    """Records operational event into audit_logs table."""
    audit_entry = AuditLog(
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        details=details,
        status=status,
        client_ip=client_ip
    )
    db.add(audit_entry)
    db.commit()
    db.refresh(audit_entry)
    return audit_entry
