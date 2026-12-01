import os
from typing import Dict, Any, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status, Header, Request, Response
from fastapi.responses import PlainTextResponse, FileResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server, ServerMetricHistory
from app.models.alert import Alert, AlertSettings
from app.services.alert_dispatcher import dispatch_alert_all_channels

router = APIRouter(prefix="/agent", tags=["Agent"])

class AgentHeartbeatPayload(BaseModel):
    agent_token: str
    agent_version: Optional[str] = "1.2.0"
    hostname: Optional[str] = None
    ip_address: Optional[str] = None
    os_info: Optional[str] = None
    uptime_seconds: Optional[int] = 0
    cpu_percent: float
    ram_percent: float
    ram_used_mb: Optional[float] = None
    ram_total_mb: Optional[float] = None
    disk_percent: float
    disk_used_gb: Optional[float] = None
    disk_total_gb: Optional[float] = None
    net_in_kbps: Optional[float] = 0.0
    net_out_kbps: Optional[float] = 0.0
    load_1m: Optional[float] = 0.0
    load_5m: Optional[float] = 0.0
    load_15m: Optional[float] = 0.0
    cpu_temp: Optional[float] = None
    services: Optional[Dict[str, str]] = None
    docker: Optional[Dict[str, Any]] = None
    timestamp: Optional[str] = None

@router.post("/heartbeat")
def receive_agent_heartbeat(
    payload: AgentHeartbeatPayload,
    db: Session = Depends(get_db),
    authorization: Optional[str] = Header(None)
):
    token = payload.agent_token.strip()
    if not token and authorization and authorization.startswith("Bearer "):
        token = authorization.split("Bearer ", 1)[1].strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing agent token. Provide 'agent_token' in payload or Authorization header."
        )

    server = db.query(Server).filter(Server.agent_token == token).first()
    if not server:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid agent token. Node not recognized in DevOpsHub registry."
        )

    now = datetime.now(timezone.utc)

    # 1. Update Server snapshot
    server.status = "online"
    server.status_message = f"Agent v{payload.agent_version} active"
    server.last_heartbeat_at = now
    server.last_checked_at = now
    if payload.os_info:
        server.os_info = payload.os_info
    if payload.uptime_seconds is not None:
        server.uptime_seconds = payload.uptime_seconds

    server.last_cpu_percent = round(payload.cpu_percent, 1)
    server.last_ram_percent = round(payload.ram_percent, 1)
    server.last_disk_percent = round(payload.disk_percent, 1)

    if payload.ram_total_mb:
        server.total_ram_mb = payload.ram_total_mb
    if payload.disk_total_gb:
        server.total_disk_gb = payload.disk_total_gb

    server.net_in_kbps = payload.net_in_kbps or 0.0
    server.net_out_kbps = payload.net_out_kbps or 0.0
    server.load_1m = payload.load_1m or 0.0
    server.load_5m = payload.load_5m or 0.0
    server.load_15m = payload.load_15m or 0.0
    server.cpu_temp = payload.cpu_temp

    # 2. Record to Time-Series Metric History
    history_entry = ServerMetricHistory(
        server_id=server.id,
        timestamp=now,
        cpu_percent=payload.cpu_percent,
        ram_percent=payload.ram_percent,
        ram_used_mb=payload.ram_used_mb,
        ram_total_mb=payload.ram_total_mb,
        disk_percent=payload.disk_percent,
        disk_used_gb=payload.disk_used_gb,
        disk_total_gb=payload.disk_total_gb,
        net_in_kbps=payload.net_in_kbps or 0.0,
        net_out_kbps=payload.net_out_kbps or 0.0,
        load_1m=payload.load_1m or 0.0
    )
    db.add(history_entry)

    # 3. Resolve any active offline alert for this server
    active_offline_alert = db.query(Alert).filter(
        Alert.server_id == server.id,
        Alert.alert_type == "offline",
        Alert.is_resolved == False
    ).first()
    if active_offline_alert:
        active_offline_alert.is_resolved = True
        active_offline_alert.resolved_at = datetime.utcnow()

    # 4. Threshold Alert Checks
    settings_rec = db.query(AlertSettings).first()
    if settings_rec and settings_rec.is_enabled:
        # CPU Threshold
        if payload.cpu_percent >= settings_rec.cpu_threshold:
            existing = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "cpu",
                Alert.is_resolved == False
            ).first()
            if not existing:
                alert = Alert(
                    server_id=server.id,
                    server_name=server.name,
                    alert_type="cpu",
                    level="warning" if payload.cpu_percent < 95.0 else "critical",
                    message=f"CPU usage high on {server.name}: {payload.cpu_percent}% (Threshold: {settings_rec.cpu_threshold}%)",
                    metric_value=payload.cpu_percent,
                    threshold=settings_rec.cpu_threshold,
                    is_resolved=False
                )
                db.add(alert)
                db.flush()
                dispatch_alert_all_channels(settings_rec, f"Alert: {alert.server_name}", alert.message, alert.level)
        else:
            # Auto-resolve CPU alert if usage normalized
            cpu_alert = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "cpu",
                Alert.is_resolved == False
            ).first()
            if cpu_alert:
                cpu_alert.is_resolved = True
                cpu_alert.resolved_at = datetime.utcnow()

        # RAM Threshold
        if payload.ram_percent >= settings_rec.ram_threshold:
            existing = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "ram",
                Alert.is_resolved == False
            ).first()
            if not existing:
                alert = Alert(
                    server_id=server.id,
                    server_name=server.name,
                    alert_type="ram",
                    level="warning" if payload.ram_percent < 95.0 else "critical",
                    message=f"Memory load critical on {server.name}: {payload.ram_percent}% (Threshold: {settings_rec.ram_threshold}%)",
                    metric_value=payload.ram_percent,
                    threshold=settings_rec.ram_threshold,
                    is_resolved=False
                )
                db.add(alert)
                db.flush()
                dispatch_alert_all_channels(settings_rec, f"Alert: {alert.server_name}", alert.message, alert.level)
        else:
            ram_alert = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "ram",
                Alert.is_resolved == False
            ).first()
            if ram_alert:
                ram_alert.is_resolved = True
                ram_alert.resolved_at = datetime.utcnow()

        # Disk Threshold
        if payload.disk_percent >= settings_rec.disk_threshold:
            existing = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "disk",
                Alert.is_resolved == False
            ).first()
            if not existing:
                alert = Alert(
                    server_id=server.id,
                    server_name=server.name,
                    alert_type="disk",
                    level="critical",
                    message=f"Storage volume nearly full on {server.name}: {payload.disk_percent}% (Threshold: {settings_rec.disk_threshold}%)",
                    metric_value=payload.disk_percent,
                    threshold=settings_rec.disk_threshold,
                    is_resolved=False
                )
                db.add(alert)
                db.flush()
                dispatch_alert_all_channels(settings_rec, f"Alert: {alert.server_name}", alert.message, alert.level)
        else:
            disk_alert = db.query(Alert).filter(
                Alert.server_id == server.id,
                Alert.alert_type == "disk",
                Alert.is_resolved == False
            ).first()
            if disk_alert:
                disk_alert.is_resolved = True
                disk_alert.resolved_at = datetime.utcnow()

    db.commit()

    return {
        "status": "ok",
        "server_id": server.id,
        "server_name": server.name,
        "message": "Telemetry accepted and indexed"
    }

@router.get("/install.sh", response_class=PlainTextResponse)
def get_install_script():
    """Serves the automated bash install script for nodes."""
    script_path = os.path.join(os.path.dirname(__file__), "..", "agent", "install.sh")
    if os.path.exists(script_path):
        with open(script_path, "r", encoding="utf-8") as f:
            return f.read()
    raise HTTPException(status_code=404, detail="Install script not found")

@router.get("/devopshub_agent.py", response_class=PlainTextResponse)
def get_agent_code():
    """Serves the raw agent python script for download during installation."""
    script_path = os.path.join(os.path.dirname(__file__), "..", "agent", "devopshub_agent.py")
    if os.path.exists(script_path):
        with open(script_path, "r", encoding="utf-8") as f:
            return f.read()
    raise HTTPException(status_code=404, detail="Agent script not found")
