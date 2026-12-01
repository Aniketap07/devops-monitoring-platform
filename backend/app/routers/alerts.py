import logging
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, or_
from typing import List, Optional, Dict, Any

from app.database import get_db
from app.models.server import Server
from app.models.alert import Alert, AlertSettings, PingAlertRule
from app.schemas.features import (
    AlertSettingsSchema,
    AlertResponse,
    AlertAcknowledgeRequest,
    AlertResolveRequest,
    AlertStatsResponse,
    PingAlertRuleCreate,
    PingAlertRuleResponse,
    PingTriggerRequest,
    TestFunctionalityAlertRequest
)
from app.services.monitoring import MonitoringService
from app.services.audit_service import log_action
from app.services.alert_dispatcher import (
    send_discord_webhook,
    send_telegram_notification,
    send_slack_webhook,
    send_google_chat_webhook,
    send_email_notification,
    send_custom_webhook,
    dispatch_alert_all_channels,
    create_and_dispatch_alert
)
from app.dependencies.auth import get_current_user, require_permission
from app.models.user import User

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/alerts",
    tags=["Alerts"],
    dependencies=[Depends(require_permission("alerts", "read_only"))]
)

def send_webhook_notification(settings_obj, message: str, title: str = "Resource Alert", level: str = "warning"):
    """Dispatches alert notifications across all configured channels."""
    if not settings_obj:
        return
    try:
        dispatch_alert_all_channels(settings_obj, title, message, level)
    except Exception as e:
        logger.warning(f"Failed to deliver multi-channel alert: {e}")

@router.get("/stats", response_model=AlertStatsResponse)
def get_alert_stats(db: Session = Depends(get_db)):
    """Computes high-level aggregated alert statistics for the monitoring dashboard."""
    now_utc = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_today = datetime(now_utc.year, now_utc.month, now_utc.day)

    total_active = db.query(Alert).filter(Alert.is_resolved == False).count()
    critical_count = db.query(Alert).filter(Alert.is_resolved == False, Alert.level == "critical").count()
    warning_count = db.query(Alert).filter(Alert.is_resolved == False, Alert.level == "warning").count()
    resolved_count = db.query(Alert).filter(Alert.is_resolved == True).count()
    unacknowledged_count = db.query(Alert).filter(Alert.is_resolved == False, Alert.is_acknowledged == False).count()
    generated_today_count = db.query(Alert).filter(Alert.created_at >= start_of_today).count()

    return AlertStatsResponse(
        total_active=total_active,
        critical_count=critical_count,
        warning_count=warning_count,
        resolved_count=resolved_count,
        unacknowledged_count=unacknowledged_count,
        generated_today_count=generated_today_count
    )

@router.get("/settings", response_model=AlertSettingsSchema)
def get_alert_settings(db: Session = Depends(get_db)):
    """Retrieves alert threshold settings with sensitive passwords masked."""
    settings = db.query(AlertSettings).first()
    if not settings:
        settings = AlertSettings(
            cpu_threshold=85.0,
            ram_threshold=90.0,
            disk_threshold=85.0,
            is_enabled=True
        )
        db.add(settings)
        db.commit()
        db.refresh(settings)

    # Mask password for security
    masked_pw = "********" if settings.smtp_password else None

    return AlertSettingsSchema(
        cpu_threshold=settings.cpu_threshold,
        ram_threshold=settings.ram_threshold,
        disk_threshold=settings.disk_threshold,
        cpu_duration_seconds=settings.cpu_duration_seconds if settings.cpu_duration_seconds is not None else 60,
        ram_duration_seconds=settings.ram_duration_seconds if settings.ram_duration_seconds is not None else 60,
        disk_duration_seconds=settings.disk_duration_seconds if settings.disk_duration_seconds is not None else 120,
        cooldown_minutes=settings.cooldown_minutes if settings.cooldown_minutes is not None else 15,
        consecutive_failure_threshold=settings.consecutive_failure_threshold if settings.consecutive_failure_threshold is not None else 1,
        notify_recovery=settings.notify_recovery if settings.notify_recovery is not None else True,
        alert_severity=settings.alert_severity or "warning",
        smtp_host=settings.smtp_host,
        smtp_port=settings.smtp_port or 587,
        smtp_username=settings.smtp_username,
        smtp_password=masked_pw,
        smtp_sender=settings.smtp_sender,
        smtp_use_tls=settings.smtp_use_tls if settings.smtp_use_tls is not None else True,
        email_recipient=settings.email_recipient,
        email_enabled=settings.email_enabled if settings.email_enabled is not None else False,
        telegram_bot_token=settings.telegram_bot_token,
        telegram_chat_id=settings.telegram_chat_id,
        telegram_enabled=settings.telegram_enabled if settings.telegram_enabled is not None else True,
        webhook_url=settings.webhook_url,
        webhook_method=settings.webhook_method or "POST",
        webhook_headers=settings.webhook_headers,
        webhook_enabled=settings.webhook_enabled if settings.webhook_enabled is not None else True,
        google_chat_webhook_url=settings.google_chat_webhook_url,
        google_chat_enabled=settings.google_chat_enabled if settings.google_chat_enabled is not None else True,
        discord_webhook_url=settings.discord_webhook_url,
        discord_enabled=settings.discord_enabled if settings.discord_enabled is not None else True,
        slack_webhook_url=settings.slack_webhook_url,
        slack_enabled=settings.slack_enabled if settings.slack_enabled is not None else True,
        is_enabled=settings.is_enabled
    )

@router.post("/settings", response_model=AlertSettingsSchema)
def update_alert_settings(
    payload: AlertSettingsSchema,
    request: Request,
    db: Session = Depends(get_db)
):
    """Updates threshold alert settings and multi-channel notification parameters."""
    settings = db.query(AlertSettings).first()
    if not settings:
        settings = AlertSettings()
        db.add(settings)

    settings.cpu_threshold = payload.cpu_threshold
    settings.ram_threshold = payload.ram_threshold
    settings.disk_threshold = payload.disk_threshold
    settings.cpu_duration_seconds = payload.cpu_duration_seconds
    settings.ram_duration_seconds = payload.ram_duration_seconds
    settings.disk_duration_seconds = payload.disk_duration_seconds
    settings.cooldown_minutes = payload.cooldown_minutes
    settings.consecutive_failure_threshold = payload.consecutive_failure_threshold
    settings.notify_recovery = payload.notify_recovery
    settings.alert_severity = payload.alert_severity

    # Email
    settings.smtp_host = payload.smtp_host
    settings.smtp_port = payload.smtp_port
    settings.smtp_username = payload.smtp_username
    if payload.smtp_password and payload.smtp_password != "********":
        settings.smtp_password = payload.smtp_password
    settings.smtp_sender = payload.smtp_sender
    settings.smtp_use_tls = payload.smtp_use_tls
    settings.email_recipient = payload.email_recipient
    settings.email_enabled = payload.email_enabled

    # Telegram
    settings.telegram_bot_token = payload.telegram_bot_token
    settings.telegram_chat_id = payload.telegram_chat_id
    settings.telegram_enabled = payload.telegram_enabled

    # Webhook
    settings.webhook_url = payload.webhook_url
    settings.webhook_method = payload.webhook_method
    settings.webhook_headers = payload.webhook_headers
    settings.webhook_enabled = payload.webhook_enabled

    # Google Chat
    settings.google_chat_webhook_url = payload.google_chat_webhook_url
    settings.google_chat_enabled = payload.google_chat_enabled

    # Discord & Slack
    settings.discord_webhook_url = payload.discord_webhook_url
    settings.discord_enabled = payload.discord_enabled
    settings.slack_webhook_url = payload.slack_webhook_url
    settings.slack_enabled = payload.slack_enabled

    settings.is_enabled = payload.is_enabled
    db.commit()
    db.refresh(settings)

    log_action(
        db,
        action="ALERT_SETTINGS_UPDATE",
        resource_type="settings",
        resource_id="alerts",
        details="Updated alert thresholds and multi-channel notification credentials",
        status="success",
        client_ip=request.client.host if request.client else None
    )

    return get_alert_settings(db)

@router.post("/test-channel")
def test_notification_channel(payload: dict):
    """Dispatches a test notification to verify delivery on a specific channel."""
    channel = payload.get("channel", "").lower()
    test_title = "DevOpsHub Channel Delivery Test"
    test_msg = "✅ Connection successful! This is a test alert verifying your DevOpsHub notification channel."

    if channel == "email":
        host = payload.get("smtp_host")
        port = int(payload.get("smtp_port") or 587)
        user = payload.get("smtp_username")
        pw = payload.get("smtp_password")
        sender = payload.get("smtp_sender") or "alerts@devopshub.local"
        recipient = payload.get("email_recipient")
        use_tls = bool(payload.get("smtp_use_tls", True))
        if not host or not recipient:
            raise HTTPException(status_code=400, detail="Missing SMTP host or recipient email")
        res = send_email_notification(
            smtp_host=host,
            smtp_port=port,
            smtp_username=user,
            smtp_password=pw,
            sender_email=sender,
            recipient_emails=recipient,
            title=test_title,
            message=test_msg,
            level="info",
            use_tls=use_tls
        )
        return res

    elif channel == "discord":
        url = payload.get("url")
        if not url:
            raise HTTPException(status_code=400, detail="Missing Discord Webhook URL")
        return send_discord_webhook(url, test_title, test_msg, level="info")

    elif channel == "telegram":
        token = payload.get("token")
        chat_id = payload.get("chat_id")
        if not token or not chat_id:
            raise HTTPException(status_code=400, detail="Missing Telegram Bot Token or Chat ID")
        return send_telegram_notification(token, chat_id, test_msg)

    elif channel == "slack":
        url = payload.get("url")
        if not url:
            raise HTTPException(status_code=400, detail="Missing Slack Webhook URL")
        return send_slack_webhook(url, test_msg, level="info")

    elif channel in ("google_chat", "googlechat", "gchat"):
        url = payload.get("url")
        if not url:
            raise HTTPException(status_code=400, detail="Missing Google Chat Webhook URL")
        return send_google_chat_webhook(url, test_title, test_msg, level="info")

    elif channel == "webhook":
        url = payload.get("url")
        if not url:
            raise HTTPException(status_code=400, detail="Missing Webhook URL")
        method = payload.get("method", "POST")
        headers = payload.get("headers")
        return send_custom_webhook(url, method=method, headers_json=headers, payload={"event": "test", "message": test_msg})

    else:
        raise HTTPException(status_code=400, detail="Unsupported channel type")

@router.get("", response_model=List[AlertResponse])
def list_alerts(
    resolved: Optional[bool] = None,
    acknowledged: Optional[bool] = None,
    level: Optional[str] = None,
    alert_type: Optional[str] = None,
    site_id: Optional[int] = None,
    search: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db)
):
    """Lists alerts with rich filters for severity, type, acknowledgment, site, and keyword."""
    q = db.query(Alert)

    if resolved is not None:
        q = q.filter(Alert.is_resolved == resolved)
    if acknowledged is not None:
        q = q.filter(Alert.is_acknowledged == acknowledged)
    if level and level != "all":
        q = q.filter(Alert.level == level)
    if alert_type and alert_type != "all":
        q = q.filter(Alert.alert_type == alert_type)
    if site_id:
        q = q.filter(Alert.site_id == site_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        q = q.filter(or_(Alert.message.ilike(term), Alert.server_name.ilike(term), Alert.site_url.ilike(term)))

    return q.order_by(desc(Alert.created_at)).limit(limit).all()

@router.post("/{id}/acknowledge")
def acknowledge_alert(id: int, payload: AlertAcknowledgeRequest, db: Session = Depends(get_db)):
    """Marks an active alert as acknowledged by an operator."""
    alert = db.query(Alert).filter(Alert.id == id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    alert.is_acknowledged = True
    alert.acknowledged_at = now
    alert.acknowledged_by = payload.acknowledged_by or "Admin"
    db.commit()
    return {"success": True, "message": f"Alert {id} acknowledged by {alert.acknowledged_by}"}

@router.post("/{id}/resolve")
def resolve_alert(id: int, payload: Optional[AlertResolveRequest] = None, db: Session = Depends(get_db)):
    """Marks an alert as manually resolved with audit history."""
    alert = db.query(Alert).filter(Alert.id == id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    alert.is_resolved = True
    alert.resolved_at = now
    alert.resolved_by = payload.resolved_by if payload else "Operator"
    db.commit()
    return {"success": True, "message": f"Alert {id} marked as resolved."}

@router.post("/{id}/retry")
def retry_alert_notification(id: int, db: Session = Depends(get_db)):
    """Retries notification delivery for a specific alert across all enabled channels."""
    alert = db.query(Alert).filter(Alert.id == id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")

    settings = db.query(AlertSettings).first()
    if not settings:
        raise HTTPException(status_code=400, detail="Alert settings not configured")

    title = f"[{alert.level.upper()}] {alert.server_name or 'Alert'}: {alert.alert_type}"
    delivery = dispatch_alert_all_channels(settings, title, alert.message, level=alert.level)
    alert.notification_status = "sent"
    db.commit()
    return {"success": True, "message": "Notification retry dispatched", "delivery": delivery}

@router.post("/evaluate")
def evaluate_server_alerts(db: Session = Depends(get_db)):
    """Scans all servers and evaluates whether any exceed configured thresholds."""
    settings = db.query(AlertSettings).first()
    if not settings or not settings.is_enabled:
        return {"evaluated": 0, "new_alerts": 0, "message": "Alerts disabled"}

    servers = db.query(Server).all()
    mon_svc = MonitoringService(db=db)
    new_alerts = 0

    for s in servers:
        try:
            m = mon_svc.get_metrics(s)
            # CPU check
            if m.cpu_percent >= settings.cpu_threshold:
                existing = db.query(Alert).filter(
                    Alert.server_id == s.id,
                    Alert.alert_type == "cpu",
                    Alert.is_resolved == False
                ).first()
                if not existing:
                    msg = f"High CPU usage on '{s.name}': {m.cpu_percent:.1f}% (Threshold: {settings.cpu_threshold}%)"
                    alert = Alert(
                        server_id=s.id,
                        server_name=s.name,
                        alert_type="cpu",
                        level="critical" if m.cpu_percent > 95 else "warning",
                        message=msg,
                        metric_value=m.cpu_percent,
                        threshold=settings.cpu_threshold
                    )
                    db.add(alert)
                    new_alerts += 1
                    if settings.is_enabled:
                        send_webhook_notification(settings, msg, title=f"High CPU: {s.name}", level="warning")

            # RAM check
            if m.ram_percent >= settings.ram_threshold:
                existing = db.query(Alert).filter(
                    Alert.server_id == s.id,
                    Alert.alert_type == "ram",
                    Alert.is_resolved == False
                ).first()
                if not existing:
                    msg = f"High Memory usage on '{s.name}': {m.ram_percent:.1f}% (Threshold: {settings.ram_threshold}%)"
                    alert = Alert(
                        server_id=s.id,
                        server_name=s.name,
                        alert_type="ram",
                        level="critical" if m.ram_percent > 95 else "warning",
                        message=msg,
                        metric_value=m.ram_percent,
                        threshold=settings.ram_threshold
                    )
                    db.add(alert)
                    new_alerts += 1
                    if settings.is_enabled:
                        send_webhook_notification(settings, msg, title=f"High RAM: {s.name}", level="warning")

            # Disk check
            if m.disk_percent >= settings.disk_threshold:
                existing = db.query(Alert).filter(
                    Alert.server_id == s.id,
                    Alert.alert_type == "disk",
                    Alert.is_resolved == False
                ).first()
                if not existing:
                    msg = f"High Disk utilization on '{s.name}': {m.disk_percent:.1f}% (Threshold: {settings.disk_threshold}%)"
                    alert = Alert(
                        server_id=s.id,
                        server_name=s.name,
                        alert_type="disk",
                        level="critical" if m.disk_percent > 95 else "warning",
                        message=msg,
                        metric_value=m.disk_percent,
                        threshold=settings.disk_threshold
                    )
                    db.add(alert)
                    new_alerts += 1
                    if settings.is_enabled:
                        send_webhook_notification(settings, msg, title=f"High Disk: {s.name}", level="warning")
        except Exception as err:
            logger.debug(f"Could not poll server {s.name} for alerts: {err}")

    if new_alerts > 0:
        db.commit()

    return {"evaluated": len(servers), "new_alerts": new_alerts}

@router.post("/test-webhook")
def test_webhook_dispatch(db: Session = Depends(get_db)):
    """Dispatches a test notification to all configured alert channels."""
    settings = db.query(AlertSettings).first()
    if not settings:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No alert settings found.")

    try:
        delivery = dispatch_alert_all_channels(
            settings,
            title="DevOpsHub Channel Test",
            message="✅ DevOpsHub Alert Test: Multi-channel integration is working properly! System monitoring is active.",
            level="info"
        )
        return {"success": True, "message": "Test notification dispatched to configured channels.", "delivery": delivery}
    except Exception as e:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=f"Webhook delivery failed: {str(e)}")

@router.post("/test-functionality")
def test_functionality_alert(payload: TestFunctionalityAlertRequest, db: Session = Depends(get_db)):
    """
    Triggers a verified incident alert simulation for any platform functionality,
    saving the incident into the database and broadcasting it to active notification channels.
    Supports individual functionality tests (cpu, ram, disk, server_offline, site_down, site_slow,
    ssl_expiring, ping_loss, docker_container_down, k8s_pod_crash, pipeline_failed, ansible_failed,
    service_failed, self_healing_watchdog, backup_failed, security_breach) or 'all' to test everything.
    """
    func_key = payload.functionality.strip().lower()

    # Map common aliases
    alias_map = {
        "docker": "docker_container_down",
        "container": "docker_container_down",
        "k8s": "k8s_pod_crash",
        "kubernetes": "k8s_pod_crash",
        "pipeline": "pipeline_failed",
        "cicd": "pipeline_failed",
        "ansible": "ansible_failed",
        "playbook": "ansible_failed",
        "service": "service_failed",
        "systemd": "service_failed",
        "watchdog": "self_healing_watchdog",
        "self_healing": "self_healing_watchdog",
        "backup": "backup_failed",
        "security": "security_breach",
        "auth": "security_breach",
        "server": "server_offline",
        "offline": "server_offline",
        "site": "site_down",
        "ssl": "ssl_expiring",
        "ping": "ping_loss"
    }
    func_key = alias_map.get(func_key, func_key)

    configs = {
        "cpu": {
            "type": "cpu",
            "level": payload.level or "critical",
            "title": f"High CPU Alert: {payload.target_name or 'Production Cluster Host'}",
            "message": payload.custom_message or f"🚨 [System Telemetry] High CPU usage on '{payload.target_name or 'Production Cluster Host'}': 96.8% (Threshold: 85.0%, sustained 120s). Source: Central Telemetry Engine.",
            "server_name": payload.target_name or "Production Cluster Host",
            "metric_value": 96.8,
            "threshold": 85.0
        },
        "ram": {
            "type": "ram",
            "level": payload.level or "critical",
            "title": f"High RAM Alert: {payload.target_name or 'App-Worker-01'}",
            "message": payload.custom_message or f"🚨 [System Telemetry] Memory utilization critical on '{payload.target_name or 'App-Worker-01'}': 94.2% (Threshold: 90.0%, 30.1GB / 32GB).",
            "server_name": payload.target_name or "App-Worker-01",
            "metric_value": 94.2,
            "threshold": 90.0
        },
        "disk": {
            "type": "disk",
            "level": payload.level or "warning",
            "title": f"Disk Space Alert: {payload.target_name or 'Data-Volume-NVMe'}",
            "message": payload.custom_message or f"🚨 [Storage] Disk partition '{payload.target_name or '/var/lib/docker'}' utilization at 91.5% (Threshold: 85.0%, 14GB free).",
            "server_name": payload.target_name or "Central Storage Node",
            "metric_value": 91.5,
            "threshold": 85.0
        },
        "server_offline": {
            "type": "server_offline",
            "level": "critical",
            "title": f"Server Unreachable: {payload.target_name or 'Edge-Worker-03'}",
            "message": payload.custom_message or f"🔴 [Infrastructure] Server '{payload.target_name or 'Edge-Worker-03'}' (192.168.1.103) is OFFLINE! Ping failed, SSH unreachable, agent disconnected.",
            "server_name": payload.target_name or "Edge-Worker-03",
            "metric_value": 0.0,
            "threshold": 0.0
        },
        "site_down": {
            "type": "site_down",
            "level": "critical",
            "title": f"Site Down Alert: {payload.target_name or 'Customer Portal'}",
            "message": payload.custom_message or f"🔴 [Website Monitor] Website '{payload.target_name or 'Customer Portal'}' (https://portal.company.com) is DOWN! Error: HTTP 503 Service Unavailable (3 consecutive failures).",
            "server_name": payload.target_name or "Customer Portal",
            "site_url": "https://portal.company.com",
            "metric_value": 2800.0,
            "threshold": 5000.0
        },
        "site_slow": {
            "type": "site_slow",
            "level": "warning",
            "title": f"High Response Time: {payload.target_name or 'API Gateway'}",
            "message": payload.custom_message or f"⚠️ [Website Monitor] Target '{payload.target_name or 'API Gateway'}' response latency is degraded: 4210ms (Configured threshold: 2000ms).",
            "server_name": payload.target_name or "API Gateway",
            "site_url": "https://api.company.com",
            "metric_value": 4210.0,
            "threshold": 2000.0
        },
        "ssl_expiring": {
            "type": "ssl_expiring",
            "level": "warning",
            "title": f"SSL Expiring: {payload.target_name or 'secure.company.com'}",
            "message": payload.custom_message or f"🔒 [SSL Tracker] SSL certificate for '{payload.target_name or 'secure.company.com'}' expires in 3 days! Auto-renewal check failed.",
            "server_name": payload.target_name or "secure.company.com",
            "site_url": "https://secure.company.com",
            "metric_value": 3.0,
            "threshold": 14.0
        },
        "ping_loss": {
            "type": "ping_loss",
            "level": "critical",
            "title": f"ICMP Packet Loss: {payload.target_name or 'Firewall Gateway'}",
            "message": payload.custom_message or f"🚨 [Ping Monitor] Target '{payload.target_name or 'Firewall Gateway'}' (192.168.1.251) experienced 100.0% packet loss across 3 consecutive checks. Avg Latency: Timeout.",
            "server_name": payload.target_name or "Firewall Gateway",
            "metric_value": 100.0,
            "threshold": 20.0
        },
        "docker_container_down": {
            "type": "docker_container_down",
            "level": "critical",
            "title": f"Docker Container Crash: {payload.target_name or 'payment-gateway'}",
            "message": payload.custom_message or f"🐳 [Docker Fleet] Container '{payload.target_name or 'payment-gateway'}' on host 'DevOps-Engine' terminated unexpectedly with ExitCode 137 (OOMKilled). State: Dead.",
            "server_name": payload.target_name or "DevOps-Engine",
            "metric_value": 137.0,
            "threshold": 0.0
        },
        "k8s_pod_crash": {
            "type": "k8s_pod_crash",
            "level": "critical",
            "title": f"Kubernetes CrashLoopBackOff: {payload.target_name or 'auth-svc-6d8bf4'}",
            "message": payload.custom_message or f"☸️ [Kubernetes] Pod '{payload.target_name or 'auth-svc-6d8bf4'}' in namespace 'production' is in CrashLoopBackOff! 9 restarts in the last 15 minutes.",
            "server_name": payload.target_name or "K8s-Prod-Cluster",
            "metric_value": 9.0,
            "threshold": 3.0
        },
        "pipeline_failed": {
            "type": "pipeline_failed",
            "level": "critical",
            "title": f"CI/CD Pipeline Failed: {payload.target_name or 'Deploy Production #142'}",
            "message": payload.custom_message or f"🚀 [CI/CD Studio] Pipeline '{payload.target_name or 'Deploy Production #142'}' failed on step 'Run Unit & Security Tests'. Branch: main, Commit: a4e19f2. Status: FAILED.",
            "server_name": payload.target_name or "CI/CD Runner",
            "metric_value": 1.0,
            "threshold": 0.0
        },
        "ansible_failed": {
            "type": "ansible_failed",
            "level": "critical",
            "title": f"Ansible Playbook Failed: {payload.target_name or 'Security Hardening'}",
            "message": payload.custom_message or f"📜 [Ansible Hub] Playbook '{payload.target_name or 'Security Hardening'}' failed on target hosts: [worker-02, db-slave-01]. Error: Task 'Apply iptables rules' returned exit code 1.",
            "server_name": payload.target_name or "Ansible Controller",
            "metric_value": 2.0,
            "threshold": 0.0
        },
        "service_failed": {
            "type": "service_failed",
            "level": "critical",
            "title": f"System Service Failed: {payload.target_name or 'nginx.service'}",
            "message": payload.custom_message or f"⚙️ [Service Daemon] Unit '{payload.target_name or 'nginx.service'}' on host 'Web-Node-01' is in failed/inactive state (Result: exit-code). Daemon halted.",
            "server_name": payload.target_name or "Web-Node-01",
            "metric_value": 1.0,
            "threshold": 0.0
        },
        "self_healing_watchdog": {
            "type": "self_healing_watchdog",
            "level": "warning",
            "title": f"Watchdog Auto-Recovery: {payload.target_name or 'Redis Cache Guardian'}",
            "message": payload.custom_message or f"🤖 [Watchdog] Health check threshold exceeded (3 consecutive failures). Auto-recovery action dispatched: 'systemctl restart redis'. Service successfully recovered.",
            "server_name": payload.target_name or "Redis Cache Guardian",
            "metric_value": 3.0,
            "threshold": 3.0
        },
        "backup_failed": {
            "type": "backup_failed",
            "level": "critical",
            "title": f"Backup Failed: {payload.target_name or 'PostgreSQL Daily Snapshot'}",
            "message": payload.custom_message or f"💾 [Backups] Scheduled database backup '{payload.target_name or 'PostgreSQL Daily Snapshot'}' failed! Error: Remote storage target /mnt/backups is out of space or read-only.",
            "server_name": payload.target_name or "PostgreSQL Daily Snapshot",
            "metric_value": 1.0,
            "threshold": 0.0
        },
        "security_breach": {
            "type": "security_breach",
            "level": "critical",
            "title": f"Security Alert: {payload.target_name or 'SSH Brute Force Detected'}",
            "message": payload.custom_message or f"🛡️ [Security & Audit] SSH Brute Force attempt detected on host 'Gateway-Linux': 15 failed password attempts in 60 seconds from IP 198.51.100.44. IP address automatically blocked.",
            "server_name": payload.target_name or "Gateway-Linux",
            "metric_value": 15.0,
            "threshold": 5.0
        }
    }

    if func_key == "all":
        results = []
        for key, conf in configs.items():
            res = create_and_dispatch_alert(
                db=db,
                alert_type=conf["type"],
                level=conf["level"],
                message=conf["message"],
                title=conf["title"],
                server_name=conf.get("server_name"),
                site_url=conf.get("site_url"),
                metric_value=conf.get("metric_value"),
                threshold=conf.get("threshold"),
                is_test=True
            )
            results.append({"functionality": key, "result": res})
        return {
            "success": True,
            "count": len(results),
            "results": results,
            "message": f"Successfully generated and dispatched {len(results)} test alerts across all system functionalities."
        }

    conf = configs.get(func_key)
    if not conf:
        raise HTTPException(
            status_code=400,
            detail=f"Unknown functionality '{func_key}'. Supported: {', '.join(configs.keys())}, or 'all'"
        )

    res = create_and_dispatch_alert(
        db=db,
        alert_type=conf["type"],
        level=conf["level"],
        message=conf["message"],
        title=conf["title"],
        server_name=conf.get("server_name"),
        site_url=conf.get("site_url"),
        metric_value=conf.get("metric_value"),
        threshold=conf.get("threshold"),
        is_test=True
    )

    return {
        "success": True,
        "functionality": func_key,
        "alert": conf,
        "delivery": res
    }

# ==========================================
# Ping Loss Alert Rules & Trigger Endpoints
# ==========================================

@router.get("/ping-rules", response_model=List[PingAlertRuleResponse])
def get_ping_alert_rules(db: Session = Depends(get_db)):
    """Lists configured ping loss alert rules, seeding defaults if empty."""
    rules = db.query(PingAlertRule).order_by(PingAlertRule.id.asc()).all()
    if not rules:
        defaults = [
            PingAlertRule(
                target="8.8.8.8",
                label="Google Public DNS",
                loss_threshold_percent=20.0,
                latency_threshold_ms=100.0,
                consecutive_failures=3,
                level="warning",
                is_enabled=True,
                notify_channels=True
            ),
            PingAlertRule(
                target="192.168.1.251",
                label="Firewall / Gateway",
                loss_threshold_percent=10.0,
                latency_threshold_ms=50.0,
                consecutive_failures=2,
                level="critical",
                is_enabled=True,
                notify_channels=True
            )
        ]
        db.add_all(defaults)
        db.commit()
        rules = db.query(PingAlertRule).order_by(PingAlertRule.id.asc()).all()
    return rules

@router.post("/ping-rules", response_model=PingAlertRuleResponse)
def create_ping_alert_rule(payload: PingAlertRuleCreate, db: Session = Depends(get_db)):
    """Creates a new ping loss alert rule."""
    rule = PingAlertRule(
        target=payload.target.strip(),
        label=payload.label.strip() if payload.label else None,
        loss_threshold_percent=payload.loss_threshold_percent,
        latency_threshold_ms=payload.latency_threshold_ms,
        consecutive_failures=payload.consecutive_failures,
        level=payload.level,
        is_enabled=payload.is_enabled,
        notify_channels=payload.notify_channels
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule

@router.put("/ping-rules/{id}", response_model=PingAlertRuleResponse)
def update_ping_alert_rule(id: int, payload: PingAlertRuleCreate, db: Session = Depends(get_db)):
    """Updates an existing ping loss alert rule."""
    rule = db.query(PingAlertRule).filter(PingAlertRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")
    
    rule.target = payload.target.strip()
    rule.label = payload.label.strip() if payload.label else None
    rule.loss_threshold_percent = payload.loss_threshold_percent
    rule.latency_threshold_ms = payload.latency_threshold_ms
    rule.consecutive_failures = payload.consecutive_failures
    rule.level = payload.level
    rule.is_enabled = payload.is_enabled
    rule.notify_channels = payload.notify_channels
    
    db.commit()
    db.refresh(rule)
    return rule

@router.delete("/ping-rules/{id}")
def delete_ping_alert_rule(id: int, db: Session = Depends(get_db)):
    """Deletes a ping loss alert rule."""
    rule = db.query(PingAlertRule).filter(PingAlertRule.id == id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Rule not found")
    db.delete(rule)
    db.commit()
    return {"message": "Ping alert rule deleted"}

# In-memory consecutive failure counter per rule and target: { "rule_id:clean_target": count }
_ping_failure_counts: Dict[str, int] = {}

def evaluate_and_dispatch_ping_alert(
    db: Session,
    target: str,
    packet_loss_percent: float,
    label: Optional[str] = None,
    rtt_avg_ms: Optional[float] = None,
    server_id: Optional[int] = None,
    server_name: Optional[str] = None,
    is_test: bool = False
) -> Dict[str, Any]:
    """
    Evaluates packet loss against active PingAlertRules.
    Only creates an Alert and dispatches notifications when consecutive failures
    reach or exceed the configured consecutive_failures threshold.
    If packet loss drops below threshold or is 0%, failure counters are reset and alerts resolved.
    """
    rules = db.query(PingAlertRule).filter(PingAlertRule.is_enabled == True).all()
    created_alert_ids = []
    recovered_count = 0

    clean_target = target.strip()
    target_norm = clean_target.lower()

    # Find matching rules
    matched_rules = []
    for r in rules:
        r_target = r.target.strip().lower()
        if r_target == "*" or r_target == target_norm or target_norm.startswith(r_target):
            matched_rules.append(r)
        elif r.label and label and r.label.strip().lower() == label.strip().lower():
            matched_rules.append(r)

    # If no custom rule matches and packet loss is extreme (>=50%), evaluate as critical fallback
    if not matched_rules and packet_loss_percent >= 50.0:
        fallback_rule = PingAlertRule(
            target=clean_target,
            label=label or clean_target,
            loss_threshold_percent=50.0,
            consecutive_failures=3,
            level="critical",
            is_enabled=True,
            notify_channels=True
        )
        matched_rules.append(fallback_rule)

    from datetime import timedelta

    settings_obj = db.query(AlertSettings).first()
    cooldown_mins = getattr(settings_obj, "cooldown_minutes", 15) or 15
    cooldown_cutoff = datetime.utcnow() - timedelta(minutes=cooldown_mins)

    for rule in matched_rules:
        rule_key = f"{rule.id or 'fb'}:{target_norm}"
        req_consecutive = max(1, getattr(rule, "consecutive_failures", 1) or 1)

        if packet_loss_percent >= rule.loss_threshold_percent:
            # Increment failure counter for this rule and target
            current_count = _ping_failure_counts.get(rule_key, 0) + 1
            _ping_failure_counts[rule_key] = current_count

            # If not a test and haven't met custom consecutive breach count yet, wait
            if not is_test and current_count < req_consecutive:
                logger.info(
                    f"Ping breach for target '{clean_target}': {current_count}/{req_consecutive} "
                    f"consecutive failures ({packet_loss_percent:.1f}% loss). Alert held."
                )
                continue

            # Check for any alert triggered for this target within the cooldown window (default 15 mins)
            # to strictly prevent alert spam, notification flooding, and rapid flapping
            recent_alert = db.query(Alert).filter(
                Alert.alert_type == "ping_loss",
                Alert.message.contains(clean_target),
                Alert.created_at >= cooldown_cutoff
            ).order_by(Alert.id.desc()).first()

            # Also check if there is an active unresolved alert
            active_alert = db.query(Alert).filter(
                Alert.is_resolved == False,
                Alert.alert_type == "ping_loss",
                Alert.message.contains(clean_target)
            ).first()

            if not recent_alert and not active_alert:
                display_name = label or rule.label or clean_target
                consecutive_desc = f"for {current_count} consecutive checks" if not is_test else "(manual test trigger)"
                msg = (
                    f"🚨 Ping Packet Loss Alert: Target '{display_name}' ({clean_target}) "
                    f"experienced {packet_loss_percent:.1f}% packet loss {consecutive_desc} "
                    f"(configured threshold: >={rule.loss_threshold_percent:.1f}%, required drop count: >={req_consecutive}x). "
                    f"Avg Latency: {f'{rtt_avg_ms:.1f}ms' if rtt_avg_ms else 'Timeout / High'}. "
                    f"Source: {server_name or 'DevOpsHub'}"
                )
                
                alert = Alert(
                    server_id=server_id,
                    server_name=server_name,
                    alert_type="ping_loss",
                    level=rule.level,
                    message=msg,
                    metric_value=float(packet_loss_percent),
                    threshold=float(rule.loss_threshold_percent),
                    is_resolved=False,
                    notification_status="sent" if rule.notify_channels else "pending"
                )
                db.add(alert)
                db.commit()
                db.refresh(alert)
                created_alert_ids.append(alert.id)

                if rule.notify_channels and settings_obj:
                    try:
                        title_str = (
                            f"High Ping Loss: {display_name} ({packet_loss_percent:.1f}%, {current_count}x breaches)"
                            if not is_test else f"Test Ping Alert: {display_name}"
                        )
                        send_webhook_notification(
                            settings_obj,
                            msg,
                            title=title_str,
                            level=rule.level
                        )
                    except Exception as e:
                        logger.error(f"Failed to dispatch ping alert notification: {e}")

        else:
            # Loss is below threshold: reset failure streak for this rule and target
            _ping_failure_counts[rule_key] = 0

            if packet_loss_percent == 0:
                # Auto-resolve existing ping loss alerts when target fully recovers
                active_alerts = db.query(Alert).filter(
                    Alert.is_resolved == False,
                    Alert.alert_type == "ping_loss",
                    Alert.message.contains(clean_target)
                ).all()

                for a in active_alerts:
                    a.is_resolved = True
                    a.resolved_at = datetime.utcnow()
                    a.resolved_by = "Auto-Recovery (0% loss probe)"
                    recovered_count += 1
                if active_alerts:
                    db.commit()

    return {
        "matched_rules": len(matched_rules),
        "alert_triggered": len(created_alert_ids) > 0,
        "created_alert_ids": created_alert_ids,
        "recovered_count": recovered_count
    }

@router.post("/ping-trigger")
def trigger_ping_alert(payload: PingTriggerRequest, db: Session = Depends(get_db)):
    """
    Manually or programmatically triggers ping packet loss evaluation against rules.
    If loss >= threshold for consecutive_failures count, generates Alert and fires multi-channel notifications.
    """
    return evaluate_and_dispatch_ping_alert(
        db,
        target=payload.target,
        packet_loss_percent=payload.packet_loss_percent,
        label=payload.label,
        rtt_avg_ms=payload.rtt_avg_ms,
        server_id=payload.server_id,
        server_name=payload.server_name,
        is_test=bool(payload.is_test)
    )
