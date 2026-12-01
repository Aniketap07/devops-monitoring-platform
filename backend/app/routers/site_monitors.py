import logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc, text

from app.database import get_db
from app.models.site_monitor import SiteMonitor, SiteCheckLog
from app.models.alert import Alert, AlertSettings
from app.services.alert_dispatcher import dispatch_alert_all_channels
from app.dependencies.auth import require_permission
from app.models.user import User
from app.schemas.site_monitor import (
    SiteMonitorCreate,
    SiteMonitorUpdate,
    SiteMonitorResponse,
    SiteCheckLogResponse,
    SiteTestProbeRequest,
    SiteTestProbeResponse,
    SiteStatsResponse,
    SiteDetailResponse,
    SiteBatchToggleRequest,
    SiteBatchToggleResponse,
    SiteBatchAlertsRequest,
    SiteBatchAlertsResponse
)
from app.services.site_monitor_service import (
    execute_site_check,
    probe_endpoint_advanced
)

logger = logging.getLogger("devopshub.sites")
router = APIRouter(
    prefix="/sites",
    tags=["Site Monitoring"],
    dependencies=[Depends(require_permission("network", "read_only"))]
)

@router.get("", response_model=List[SiteMonitorResponse])
def list_sites(
    limit: Optional[int] = Query(None, ge=1, le=500),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    """List all site monitors with sparklines fetched via a single batch window query."""
    query = db.query(SiteMonitor).order_by(desc(SiteMonitor.id))
    if limit is not None:
        sites = query.offset(offset).limit(limit).all()
    else:
        sites = query.all()

    if not sites:
        return []

    site_ids = [s.id for s in sites]
    id_list_str = ",".join(str(i) for i in site_ids)

    # Fetch last 8 checks for all queried sites in ONE single batch query
    raw_checks = db.execute(text(f"""
        SELECT id, site_id, status_code, response_time_ms, is_up, checked_at
        FROM (
            SELECT id, site_id, status_code, response_time_ms, is_up, checked_at,
                   ROW_NUMBER() OVER (PARTITION BY site_id ORDER BY checked_at DESC) as rn
            FROM site_check_logs
            WHERE site_id IN ({id_list_str})
        )
        WHERE rn <= 8
        ORDER BY site_id, checked_at ASC
    """)).fetchall()

    checks_by_site = {}
    for r in raw_checks:
        checks_by_site.setdefault(r[1], []).append({
            "id": r[0],
            "site_id": r[1],
            "status_code": r[2],
            "response_time_ms": r[3],
            "is_up": bool(r[4]),
            "checked_at": r[5]
        })

    results = []
    for site in sites:
        site_dict = SiteMonitorResponse.model_validate(site).model_dump()
        site_dict["recent_checks"] = checks_by_site.get(site.id, [])
        results.append(site_dict)

    return results

@router.get("/{site_id}/history", response_model=List[SiteCheckLogResponse])
def get_site_history(
    site_id: int,
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    """Retrieves full detailed telemetry history logs for a specific site monitor."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == site_id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")
    logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site_id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(limit)
        .all()
    )
    return logs

@router.get("/stats", response_model=SiteStatsResponse)
def get_site_stats(db: Session = Depends(get_db)):
    """Provides high-level aggregated uptime and health statistics across all site monitors."""
    sites = db.query(SiteMonitor).all()
    total = len(sites)
    active_alerts = db.query(Alert).filter(Alert.site_id != None, Alert.is_resolved == False).count()

    if total == 0:
        return SiteStatsResponse(
            total_sites=0,
            up_sites=0,
            down_sites=0,
            degraded_sites=0,
            paused_sites=0,
            avg_response_time_ms=0,
            overall_uptime_percentage=100.0,
            active_alerts_count=active_alerts
        )

    up_count = sum(1 for s in sites if s.status == "up" and s.is_active)
    degraded_count = sum(1 for s in sites if s.status == "degraded" and s.is_active)
    down_count = sum(1 for s in sites if s.status == "down" and s.is_active)
    paused_count = sum(1 for s in sites if not s.is_active)

    active_with_latency = [s.last_response_time_ms for s in sites if s.last_response_time_ms is not None and s.is_active]
    avg_latency = int(sum(active_with_latency) / len(active_with_latency)) if active_with_latency else 0

    uptimes = [s.uptime_percentage for s in sites if s.is_active]
    avg_uptime = round(sum(uptimes) / len(uptimes), 2) if uptimes else 100.0

    return SiteStatsResponse(
        total_sites=total,
        up_sites=up_count,
        down_sites=down_count,
        degraded_sites=degraded_count,
        paused_sites=paused_count,
        avg_response_time_ms=avg_latency,
        overall_uptime_percentage=avg_uptime,
        active_alerts_count=active_alerts
    )

@router.post("/probe-test", response_model=SiteTestProbeResponse)
def probe_test_url(
    payload: SiteTestProbeRequest,
    current_user: User = Depends(require_permission("network", "execute"))
):
    """Probes a custom URL before saving to verify accessibility and measure latency."""
    res = probe_endpoint_advanced(
        url=payload.url,
        method=payload.request_method,
        timeout=payload.timeout_seconds,
        custom_headers_json=payload.custom_headers,
        auth_type=payload.auth_type,
        auth_credentials=payload.auth_credentials
    )
    return SiteTestProbeResponse(
        is_up=res["is_up"],
        status_code=res["status_code"],
        response_time_ms=res["response_time_ms"],
        dns_lookup_ms=res.get("dns_lookup_ms"),
        tcp_connect_ms=res.get("tcp_connect_ms"),
        tls_handshake_ms=res.get("tls_handshake_ms"),
        redirect_count=res.get("redirect_count", 0),
        ssl_days_remaining=res.get("ssl_days_remaining"),
        ssl_valid=res.get("ssl_valid"),
        ssl_issuer=res.get("ssl_issuer"),
        error_message=res["error_message"]
    )

@router.post("", response_model=SiteMonitorResponse, status_code=status.HTTP_201_CREATED)
def create_site_monitor(
    payload: SiteMonitorCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("network", "read_write"))
):
    """Registers a new website or API monitor and immediately executes its first health check."""
    url = payload.url.strip()
    if not (url.startswith("http://") or url.startswith("https://")):
        url = "https://" + url

    site = SiteMonitor(
        name=payload.name.strip(),
        url=url,
        protocol=payload.protocol or ("https" if url.startswith("https://") else "http"),
        monitoring_node=payload.monitoring_node or "Central Node",
        request_method=payload.request_method.upper(),
        check_interval=payload.check_interval,
        timeout_seconds=payload.timeout_seconds,
        expected_status_code=payload.expected_status_code,
        keyword_check=payload.keyword_check.strip() if payload.keyword_check else None,
        follow_redirects=payload.follow_redirects,
        ssl_monitoring_enabled=payload.ssl_monitoring_enabled,
        custom_headers=payload.custom_headers,
        auth_type=payload.auth_type,
        auth_credentials=payload.auth_credentials,
        consecutive_failure_threshold=payload.consecutive_failure_threshold,
        slow_threshold_ms=payload.slow_threshold_ms,
        recovery_threshold=payload.recovery_threshold,
        cooldown_minutes=payload.cooldown_minutes,
        ssl_expiry_threshold_days=payload.ssl_expiry_threshold_days,
        notify_on_down=payload.notify_on_down,
        notify_on_recovery=payload.notify_on_recovery,
        notify_on_ssl=payload.notify_on_ssl,
        notify_on_slow=payload.notify_on_slow,
        is_active=True,
        status="pending"
    )
    db.add(site)
    db.commit()
    db.refresh(site)

    # Immediately perform initial check
    try:
        execute_site_check(site, db)
    except Exception as e:
        logger.warning(f"Initial check failed for new site {site.id}: {e}")

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(15)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.post("/batch-toggle", response_model=SiteBatchToggleResponse)
def batch_toggle_sites(payload: SiteBatchToggleRequest, db: Session = Depends(get_db)):
    """
    Pauses or resumes monitoring for all sites (or a specified list of site IDs).
    If is_active is None, toggles: if any are active, pauses all; if all are paused, activates all.
    """
    query = db.query(SiteMonitor)
    if payload.site_ids:
        query = query.filter(SiteMonitor.id.in_(payload.site_ids))

    sites = query.all()
    if not sites:
        return SiteBatchToggleResponse(
            success=True,
            updated_count=0,
            is_active=False,
            message="No site monitors found to update."
        )

    if payload.is_active is not None:
        target_state = payload.is_active
    else:
        has_active = any(s.is_active for s in sites)
        target_state = not has_active

    for s in sites:
        s.is_active = target_state
        if not target_state:
            s.status = "paused"
        elif s.status == "paused":
            s.status = "pending"

    db.commit()

    action_label = "resumed (active)" if target_state else "paused (inactive)"
    return SiteBatchToggleResponse(
        success=True,
        updated_count=len(sites),
        is_active=target_state,
        message=f"Successfully {action_label} monitoring for {len(sites)} sites."
    )

@router.post("/batch-alerts", response_model=SiteBatchAlertsResponse)
def batch_configure_alerts(payload: SiteBatchAlertsRequest, db: Session = Depends(get_db)):
    """
    Configures alert rules across all sites or a selected subset.
    Supports a master switch (all_alerts_enabled) or fine-grained rule customization.
    """
    query = db.query(SiteMonitor)
    if payload.site_ids:
        query = query.filter(SiteMonitor.id.in_(payload.site_ids))

    sites = query.all()
    if not sites:
        return SiteBatchAlertsResponse(
            success=True,
            updated_count=0,
            message="No site monitors found to update."
        )

    for s in sites:
        if payload.all_alerts_enabled is not None:
            if not payload.all_alerts_enabled:
                s.notify_on_down = False
                s.notify_on_recovery = False
                s.notify_on_ssl = False
                s.notify_on_slow = False
            else:
                s.notify_on_down = True
                s.notify_on_recovery = True
                s.notify_on_ssl = True

        if payload.notify_on_down is not None:
            s.notify_on_down = payload.notify_on_down
        if payload.notify_on_recovery is not None:
            s.notify_on_recovery = payload.notify_on_recovery
        if payload.notify_on_ssl is not None:
            s.notify_on_ssl = payload.notify_on_ssl
        if payload.notify_on_slow is not None:
            s.notify_on_slow = payload.notify_on_slow

        if payload.consecutive_failure_threshold is not None:
            s.consecutive_failure_threshold = payload.consecutive_failure_threshold
        if payload.slow_threshold_ms is not None:
            s.slow_threshold_ms = payload.slow_threshold_ms
        if payload.ssl_expiry_threshold_days is not None:
            s.ssl_expiry_threshold_days = payload.ssl_expiry_threshold_days
        if payload.cooldown_minutes is not None:
            s.cooldown_minutes = payload.cooldown_minutes

    db.commit()

    return SiteBatchAlertsResponse(
        success=True,
        updated_count=len(sites),
        message=f"Successfully applied alert customization to {len(sites)} sites."
    )

@router.get("/{id}", response_model=SiteMonitorResponse)
def get_site_details(id: int, db: Session = Depends(get_db)):
    """Returns detailed information and recent check history for a specific site monitor."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(50)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.get("/{id}/analytics", response_model=SiteDetailResponse)
def get_site_analytics(id: int, db: Session = Depends(get_db)):
    """Computes real historical response time graphs and 24h, 7d, 30d uptime percentages."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    t_24h = now - timedelta(hours=24)
    t_7d = now - timedelta(days=7)
    t_30d = now - timedelta(days=30)
    t_1h = now - timedelta(hours=1)

    all_logs_desc = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(200)
        .all()
    )

    # 24h stats
    logs_24h = [l for l in all_logs_desc if l.checked_at >= t_24h]
    uptime_24h = (
        round((sum(1 for l in logs_24h if l.is_up) / len(logs_24h)) * 100.0, 1)
        if logs_24h else (site.uptime_percentage or 100.0)
    )
    avg_latency_24h = (
        int(sum(l.response_time_ms for l in logs_24h) / len(logs_24h))
        if logs_24h else (site.last_response_time_ms or 0)
    )

    # 7d stats
    logs_7d = [l for l in all_logs_desc if l.checked_at >= t_7d]
    uptime_7d = (
        round((sum(1 for l in logs_7d if l.is_up) / len(logs_7d)) * 100.0, 1)
        if logs_7d else uptime_24h
    )

    # 30d stats
    logs_30d = [l for l in all_logs_desc if l.checked_at >= t_30d]
    uptime_30d = (
        round((sum(1 for l in logs_30d if l.is_up) / len(logs_30d)) * 100.0, 1)
        if logs_30d else uptime_7d
    )

    # Time series
    chronological = list(reversed(all_logs_desc))
    series_1h = [
        {"timestamp": l.checked_at.isoformat(), "latency": l.response_time_ms, "is_up": l.is_up, "status_code": l.status_code}
        for l in chronological if l.checked_at >= t_1h
    ]
    series_24h = [
        {"timestamp": l.checked_at.isoformat(), "latency": l.response_time_ms, "is_up": l.is_up, "status_code": l.status_code}
        for l in chronological if l.checked_at >= t_24h
    ]
    series_7d = [
        {"timestamp": l.checked_at.isoformat(), "latency": l.response_time_ms, "is_up": l.is_up, "status_code": l.status_code}
        for l in chronological
    ]

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    recent_15 = list(reversed(all_logs_desc[:15]))
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_15]

    return SiteDetailResponse(
        site=site_dict,
        uptime_24h=uptime_24h,
        uptime_7d=uptime_7d,
        uptime_30d=uptime_30d,
        avg_latency_24h=avg_latency_24h,
        recent_logs=[SiteCheckLogResponse.model_validate(l) for l in all_logs_desc[:50]],
        latency_series_1h=series_1h,
        latency_series_24h=series_24h,
        latency_series_7d=series_7d
    )

@router.put("/{id}", response_model=SiteMonitorResponse)
def update_site_monitor(id: int, payload: SiteMonitorUpdate, db: Session = Depends(get_db)):
    """Updates configuration parameters for an existing site monitor."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    if payload.name is not None:
        site.name = payload.name.strip()
    if payload.url is not None:
        u = payload.url.strip()
        if not (u.startswith("http://") or u.startswith("https://")):
            u = "https://" + u
        site.url = u
    if payload.protocol is not None:
        site.protocol = payload.protocol
    if payload.monitoring_node is not None:
        site.monitoring_node = payload.monitoring_node
    if payload.request_method is not None:
        site.request_method = payload.request_method.upper()
    if payload.check_interval is not None:
        site.check_interval = payload.check_interval
    if payload.timeout_seconds is not None:
        site.timeout_seconds = payload.timeout_seconds
    if payload.expected_status_code is not None:
        site.expected_status_code = payload.expected_status_code
    if payload.keyword_check is not None:
        site.keyword_check = payload.keyword_check.strip() if payload.keyword_check.strip() else None
    if payload.follow_redirects is not None:
        site.follow_redirects = payload.follow_redirects
    if payload.ssl_monitoring_enabled is not None:
        site.ssl_monitoring_enabled = payload.ssl_monitoring_enabled
    if payload.custom_headers is not None:
        site.custom_headers = payload.custom_headers
    if payload.auth_type is not None:
        site.auth_type = payload.auth_type
    if payload.auth_credentials is not None:
        site.auth_credentials = payload.auth_credentials
    if payload.is_active is not None:
        site.is_active = payload.is_active
        if not site.is_active:
            site.status = "paused"

    if payload.consecutive_failure_threshold is not None:
        site.consecutive_failure_threshold = payload.consecutive_failure_threshold
    if payload.slow_threshold_ms is not None:
        site.slow_threshold_ms = payload.slow_threshold_ms
    if payload.recovery_threshold is not None:
        site.recovery_threshold = payload.recovery_threshold
    if payload.cooldown_minutes is not None:
        site.cooldown_minutes = payload.cooldown_minutes
    if payload.ssl_expiry_threshold_days is not None:
        site.ssl_expiry_threshold_days = payload.ssl_expiry_threshold_days
    if payload.notify_on_down is not None:
        site.notify_on_down = payload.notify_on_down
    if payload.notify_on_recovery is not None:
        site.notify_on_recovery = payload.notify_on_recovery
    if payload.notify_on_ssl is not None:
        site.notify_on_ssl = payload.notify_on_ssl
    if payload.notify_on_slow is not None:
        site.notify_on_slow = payload.notify_on_slow

    db.commit()
    db.refresh(site)

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(15)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.delete("/{id}")
def delete_site_monitor(id: int, db: Session = Depends(get_db)):
    """Deletes a site monitor, open alerts, and its check history."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    db.query(SiteCheckLog).filter(SiteCheckLog.site_id == id).delete(synchronize_session=False)
    db.query(Alert).filter(Alert.site_id == id).delete(synchronize_session=False)
    db.delete(site)
    db.commit()
    return {"message": f"Site monitor '{site.name}' deleted successfully"}

@router.post("/{id}/check", response_model=SiteMonitorResponse)
def trigger_site_check(id: int, db: Session = Depends(get_db)):
    """Triggers an immediate on-demand probe for the specified site monitor."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    execute_site_check(site, db)

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(15)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.post("/{id}/toggle", response_model=SiteMonitorResponse)
def toggle_site_monitor(id: int, db: Session = Depends(get_db)):
    """Pauses or resumes monitoring for a site."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    site.is_active = not site.is_active
    site.status = "pending" if site.is_active else "paused"
    db.commit()
    db.refresh(site)

    if site.is_active:
        try:
            execute_site_check(site, db)
        except Exception:
            pass

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(15)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.post("/{id}/toggle-alerts", response_model=SiteMonitorResponse)
def toggle_site_alerts(id: int, db: Session = Depends(get_db)):
    """Toggles alert notifications ON or OFF for an individual site."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    # If any alert is active, turn them all off; otherwise turn down, recovery, and ssl on
    currently_on = bool(site.notify_on_down or site.notify_on_recovery or site.notify_on_ssl or site.notify_on_slow)
    new_state = not currently_on

    site.notify_on_down = new_state
    site.notify_on_recovery = new_state
    site.notify_on_ssl = new_state
    if not new_state:
        site.notify_on_slow = False

    db.commit()
    db.refresh(site)

    recent_logs = (
        db.query(SiteCheckLog)
        .filter(SiteCheckLog.site_id == site.id)
        .order_by(desc(SiteCheckLog.checked_at))
        .limit(15)
        .all()
    )
    recent_logs.reverse()

    site_dict = SiteMonitorResponse.model_validate(site).model_dump()
    site_dict["recent_checks"] = [SiteCheckLogResponse.model_validate(l) for l in recent_logs]
    return site_dict

@router.post("/{id}/test-alert")
def trigger_test_site_alert(id: int, db: Session = Depends(get_db)):
    """Dispatches a test site-down alert to Google Chat and all configured notification channels."""
    site = db.query(SiteMonitor).filter(SiteMonitor.id == id).first()
    if not site:
        raise HTTPException(status_code=404, detail="Site monitor not found")

    settings = db.query(AlertSettings).first()
    if not settings:
        raise HTTPException(status_code=400, detail="Alert settings not configured")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    alert_title = f"🚨 Site Down Alert: {site.name}"
    alert_msg = (
        f"[TEST ALERT] Website '{site.name}' ({site.url}) is DOWN!\n"
        f"Simulated Status: HTTP 503 Service Unavailable\n"
        f"Simulated Latency: 2450ms\n"
        f"Monitored Node: {site.monitoring_node or 'Central Node'}\n"
        f"Timestamp: {now.strftime('%Y-%m-%d %H:%M:%S UTC')}"
    )

    # Record alert in DB
    alert = Alert(
        site_id=site.id,
        server_name=site.name,
        site_url=site.url,
        alert_type="site_down",
        level="critical",
        message=alert_msg,
        metric_value=2450.0,
        threshold=float(site.timeout_seconds * 1000),
        is_resolved=False,
        is_acknowledged=False,
        first_triggered_at=now,
        last_triggered_at=now,
        created_at=now,
        notification_status="sent",
        notification_channel="multi"
    )
    db.add(alert)
    db.commit()

    dispatch_alert_all_channels(settings, alert_title, alert_msg, level="critical")
    return {"success": True, "message": f"Test site down alert for '{site.name}' dispatched to Google Chat and active webhooks."}
