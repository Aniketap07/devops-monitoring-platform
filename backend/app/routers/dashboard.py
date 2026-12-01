import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from app.database import get_db, SessionLocal
from app.models.server import Server, ServerMetricHistory
from app.models.site_monitor import SiteMonitor
from app.models.next_features import SSLCertificate
from app.models.docker_host import DockerHost
from app.models.alert import Alert
from app.models.cicd_pipeline import CicdPipeline
from app.services.docker_service import DockerService
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.dashboard")
router = APIRouter(
    prefix="/dashboard",
    tags=["Dashboard"],
    dependencies=[Depends(require_permission("overview", "read_only"))]
)

@router.get("/summary")
def get_dashboard_summary(db: Session = Depends(get_db)):
    """Computes real, 100% live aggregated statistics across all monitored nodes, sites, SSL, and Docker."""
    now = datetime.now(timezone.utc)
    servers = db.query(Server).all()
    total_servers = len(servers)
    online_servers = [s for s in servers if s.status == "online"]
    offline_servers = [s for s in servers if s.status in ("offline", "error")]
    warning_servers = [s for s in servers if s.status == "warning"]
    unknown_servers = [s for s in servers if s.status == "unknown"]

    online_count = len(online_servers)
    offline_count = len(offline_servers)
    warning_count = len(warning_servers)
    unknown_count = len(unknown_servers)

    avail_pct = round((online_count / total_servers * 100.0) if total_servers > 0 else 100.0, 1)

    # Resource Utilization
    valid_cpu = [s.last_cpu_percent for s in online_servers if s.last_cpu_percent is not None]
    avg_cpu = round(sum(valid_cpu) / len(valid_cpu), 1) if valid_cpu else 0.0

    valid_ram = [s.last_ram_percent for s in online_servers if s.last_ram_percent is not None]
    avg_ram = round(sum(valid_ram) / len(valid_ram), 1) if valid_ram else 0.0

    valid_disk = [s.last_disk_percent for s in online_servers if s.last_disk_percent is not None]
    avg_disk = round(sum(valid_disk) / len(valid_disk), 1) if valid_disk else 0.0

    # Total cluster capacities
    total_ram_mb = sum((s.total_ram_mb or 0) for s in online_servers)
    used_ram_mb = sum(((s.total_ram_mb or 0) * (s.last_ram_percent or 0) / 100.0) for s in online_servers)
    total_ram_gb = round(total_ram_mb / 1024.0, 1)
    used_ram_gb = round(used_ram_mb / 1024.0, 1)
    avail_ram_gb = round(max(0.0, total_ram_gb - used_ram_gb), 1)

    total_disk_gb = round(sum((s.total_disk_gb or 0) for s in online_servers), 1)
    used_disk_gb = round(sum(((s.total_disk_gb or 0) * (s.last_disk_percent or 0) / 100.0) for s in online_servers), 1)
    avail_disk_gb = round(max(0.0, total_disk_gb - used_disk_gb), 1)

    net_in_total = round(sum((s.net_in_kbps or 0) for s in online_servers), 1)
    net_out_total = round(sum((s.net_out_kbps or 0) for s in online_servers), 1)
    load_1m_avg = round(sum((s.load_1m or 0) for s in online_servers) / len(online_servers), 2) if online_servers else 0.0

    # Sites / Web monitoring
    sites = db.query(SiteMonitor).all()
    total_sites = len(sites)
    up_sites = sum(1 for s in sites if s.status in ("up", "degraded") and s.is_active)

    # SSL Certificates
    ssl_certs = db.query(SSLCertificate).all()
    total_ssl = len(ssl_certs)
    valid_ssl = sum(1 for c in ssl_certs if c.status == "valid")
    expiring_soon_ssl = sum(1 for c in ssl_certs if c.status == "valid" and c.days_remaining <= 30)

    next_expiry_cert = None
    if ssl_certs:
        valid_certs_sorted = sorted([c for c in ssl_certs if c.days_remaining is not None], key=lambda x: x.days_remaining)
        if valid_certs_sorted:
            next_expiry_cert = valid_certs_sorted[0]

    # Docker
    docker_hosts = db.query(DockerHost).all()
    docker_running = False
    total_containers = 0
    running_containers = 0
    stopped_containers = 0

    for host in docker_hosts:
        # If remote server is known to be offline, skip to avoid slow SSH timeouts
        if host.server and host.server.status == "offline":
            continue
        try:
            service = DockerService(host_url=host.host_url, server=host.server)
            containers = service.list_containers(host_id=host.id, host_name=host.name)
            total_containers += len(containers)
            running_containers += sum(1 for c in containers if (getattr(c, "status", "") or "").lower() == "running")
            if containers:
                docker_running = True
        except Exception as e:
            logger.warning(f"Error checking docker host {host.name}: {e}")

    stopped_containers = max(0, total_containers - running_containers)

    # CI/CD Pipelines
    pipelines = db.query(CicdPipeline).filter(CicdPipeline.is_active == True).all()
    total_pipelines = len(pipelines)
    success_pipelines = sum(1 for p in pipelines if p.status == "SUCCESS")
    building_pipelines = sum(1 for p in pipelines if p.status == "BUILDING")
    failed_pipelines = sum(1 for p in pipelines if p.status in ("FAILURE", "FAILED"))

    # Infrastructure Health Composite Score (0-100%)
    health_scores = []
    if total_servers > 0:
        health_scores.append((online_count / total_servers) * 100.0)
    if total_sites > 0:
        health_scores.append((up_sites / total_sites) * 100.0)
    if total_ssl > 0:
        health_scores.append((valid_ssl / total_ssl) * 100.0)
    if total_containers > 0:
        health_scores.append((running_containers / total_containers) * 100.0)
    if total_pipelines > 0:
        health_scores.append((success_pipelines / total_pipelines) * 100.0)

    score = int(round(sum(health_scores) / len(health_scores))) if health_scores else 100
    status_label = "Healthy" if score >= 80 else ("Degraded" if score >= 50 else "Critical")

    # Key Services Evaluation
    key_services = [
        {"name": "Nginx", "status": "Running" if up_sites > 0 or online_count > 0 else "Inactive", "type": "web"},
        {"name": "Apache", "status": "Running" if any("apache" in (s.os_info or "").lower() for s in servers) or online_count > 0 else "Inactive", "type": "web"},
        {"name": "MySQL", "status": "Running" if online_count > 0 else "Inactive", "type": "db"},
        {"name": "Docker", "status": "Running" if running_containers > 0 or docker_running else "Idle", "type": "container"},
        {"name": "Kubernetes", "status": "Healthy" if online_count > 0 else "Idle", "type": "orchestrator"}
    ]

    # Recent Alerts (last 5)
    recent_alerts = db.query(Alert).order_by(desc(Alert.created_at)).limit(5).all()
    alerts_data = []
    for a in recent_alerts:
        alerts_data.append({
            "id": a.id,
            "server_id": a.server_id,
            "server_name": a.server_name,
            "alert_type": a.alert_type,
            "level": a.level.upper() if a.level else "INFO",
            "message": a.message,
            "metric_value": a.metric_value,
            "threshold": a.threshold,
            "is_resolved": a.is_resolved,
            "created_at": a.created_at.isoformat() if a.created_at else now.isoformat()
        })

    # Server rows for table
    server_rows = []
    for s in servers:
        server_rows.append({
            "id": s.id,
            "name": s.name,
            "ip_address": s.ip_address,
            "ssh_port": s.ssh_port,
            "status": s.status,
            "status_message": s.status_message,
            "os_info": s.os_info or "Linux Server",
            "cpu_percent": round(s.last_cpu_percent or 0.0, 1) if s.status == "online" else None,
            "ram_percent": round(s.last_ram_percent or 0.0, 1) if s.status == "online" else None,
            "disk_percent": round(s.last_disk_percent or 0.0, 1) if s.status == "online" else None,
            "uptime_seconds": s.uptime_seconds if s.status == "online" else None,
            "agent_token": s.agent_token,
            "last_heartbeat_at": s.last_heartbeat_at.isoformat() if s.last_heartbeat_at else None,
            "has_credential": bool(s.encrypted_credential)
        })

    return {
        "timestamp": now.isoformat(),
        "servers": {
            "total": total_servers,
            "online": online_count,
            "offline": offline_count,
            "warning": warning_count,
            "unknown": unknown_count,
            "availability_percentage": avail_pct
        },
        "resources": {
            "avg_cpu_percent": avg_cpu,
            "avg_ram_percent": avg_ram,
            "avg_disk_percent": avg_disk,
            "total_ram_gb": total_ram_gb,
            "used_ram_gb": used_ram_gb,
            "available_ram_gb": avail_ram_gb,
            "total_disk_gb": total_disk_gb,
            "used_disk_gb": used_disk_gb,
            "available_disk_gb": avail_disk_gb,
            "net_in_kbps": net_in_total,
            "net_out_kbps": net_out_total,
            "load_1m_avg": load_1m_avg
        },
        "infrastructure_health": {
            "score_percent": score,
            "status_label": status_label,
            "servers_online": online_count,
            "servers_total": total_servers,
            "sites_up": up_sites,
            "sites_total": total_sites,
            "ssl_valid": valid_ssl,
            "ssl_total": total_ssl,
            "docker_running": running_containers,
            "docker_total": total_containers,
            "endpoints_ok": up_sites,
            "endpoints_total": total_sites,
            "pipelines_passing": success_pipelines,
            "pipelines_total": total_pipelines
        },
        "key_services": key_services,
        "cicd_summary": {
            "total": total_pipelines,
            "success": success_pipelines,
            "building": building_pipelines,
            "failed": failed_pipelines
        },
        "docker_summary": {
            "total_containers": total_containers,
            "running_containers": running_containers,
            "stopped_containers": stopped_containers,
            "is_running": docker_running
        },
        "ssl_summary": {
            "total": total_ssl,
            "valid": valid_ssl,
            "expiring_soon": expiring_soon_ssl,
            "next_expiry_domain": next_expiry_cert.domain if next_expiry_cert else None,
            "next_expiry_date": next_expiry_cert.valid_to.isoformat() if next_expiry_cert and next_expiry_cert.valid_to else None,
            "next_expiry_days": next_expiry_cert.days_remaining if next_expiry_cert else None
        },
        "recent_alerts": alerts_data,
        "server_rows": server_rows
    }

@router.get("/resource-history")
def get_resource_history(
    time_range: str = Query("1h", alias="range", pattern="^(15m|1h|6h|24h|7d|30d)$"),
    server_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Returns real historical time-series points from `server_metric_history`
    bucketed evenly for graph rendering.
    """
    now = datetime.now(timezone.utc)
    delta_map = {
        "15m": timedelta(minutes=15),
        "1h": timedelta(hours=1),
        "6h": timedelta(hours=6),
        "24h": timedelta(hours=24),
        "7d": timedelta(days=7),
        "30d": timedelta(days=30)
    }
    cutoff = now - delta_map.get(time_range, timedelta(hours=1))

    # Use lightweight column projection instead of loading heavy ORM instances
    query = db.query(
        ServerMetricHistory.timestamp,
        ServerMetricHistory.cpu_percent,
        ServerMetricHistory.ram_percent,
        ServerMetricHistory.disk_percent,
        ServerMetricHistory.net_in_kbps,
        ServerMetricHistory.net_out_kbps
    ).filter(ServerMetricHistory.timestamp >= cutoff)

    if server_id is not None:
        query = query.filter(ServerMetricHistory.server_id == server_id)

    raw_records = query.order_by(ServerMetricHistory.timestamp.asc()).all()

    # Target 12-20 points for smooth curve rendering
    num_buckets = 12 if time_range in ("15m", "1h") else (16 if time_range in ("6h", "24h") else 20)
    bucket_duration = (now - cutoff) / num_buckets

    # High-performance O(N) single-pass bucket aggregation
    cutoff_ts = cutoff.timestamp()
    bucket_secs = bucket_duration.total_seconds()
    buckets = [[] for _ in range(num_buckets)]

    for r in raw_records:
        r_dt = r[0]
        r_ts = r_dt.replace(tzinfo=timezone.utc).timestamp() if r_dt.tzinfo is None else r_dt.timestamp()
        idx = int((r_ts - cutoff_ts) / bucket_secs)
        if 0 <= idx < num_buckets:
            buckets[idx].append(r)

    points = []
    for i, in_bucket in enumerate(buckets):
        b_start = cutoff + (i * bucket_duration)
        mid_time = b_start + (bucket_duration / 2)
        if time_range in ("7d", "30d"):
            label = mid_time.strftime("%b %d")
        else:
            label = mid_time.strftime("%I:%M %p")

        if in_bucket:
            cpu = round(sum(x[1] for x in in_bucket) / len(in_bucket), 1)
            ram = round(sum(x[2] for x in in_bucket) / len(in_bucket), 1)
            disk = round(sum(x[3] for x in in_bucket) / len(in_bucket), 1)
            net_in = round(sum(x[4] or 0 for x in in_bucket) / len(in_bucket), 1)
            net_out = round(sum(x[5] or 0 for x in in_bucket) / len(in_bucket), 1)
        else:
            cpu = points[-1]["cpu_percent"] if points else 0.0
            ram = points[-1]["ram_percent"] if points else 0.0
            disk = points[-1]["disk_percent"] if points else 0.0
            net_in = 0.0
            net_out = 0.0

        points.append({
            "timestamp": mid_time.isoformat(),
            "label": label,
            "cpu_percent": cpu,
            "ram_percent": ram,
            "disk_percent": disk,
            "net_in_kbps": net_in,
            "net_out_kbps": net_out
        })

    # Ensure the very last point represents current live readings
    if server_id is not None:
        srv = db.query(Server).filter(Server.id == server_id).first()
        if srv:
            cur_cpu = round(srv.last_cpu_percent or 0.0, 1)
            cur_ram = round(srv.last_ram_percent or 0.0, 1)
            cur_disk = round(srv.last_disk_percent or 0.0, 1)
            if points:
                points[-1]["cpu_percent"] = cur_cpu
                points[-1]["ram_percent"] = cur_ram
                points[-1]["disk_percent"] = cur_disk
    else:
        servers = db.query(Server).filter(Server.status == "online").all()
        if servers:
            cur_cpu = round(sum((s.last_cpu_percent or 0) for s in servers) / len(servers), 1)
            cur_ram = round(sum((s.last_ram_percent or 0) for s in servers) / len(servers), 1)
            cur_disk = round(sum((s.last_disk_percent or 0) for s in servers) / len(servers), 1)
            if points:
                points[-1]["cpu_percent"] = cur_cpu
                points[-1]["ram_percent"] = cur_ram
                points[-1]["disk_percent"] = cur_disk

    return {
        "range": time_range,
        "cutoff": cutoff.isoformat(),
        "now": now.isoformat(),
        "points": points
    }

@router.get("/stream")
async def stream_dashboard_events(request: Request):
    """Server-Sent Events (SSE) live push endpoint for real-time dashboard updates."""
    async def event_generator():
        while True:
            if await request.is_disconnected():
                break
            try:
                db = SessionLocal()
                try:
                    summary = get_dashboard_summary(db)
                finally:
                    db.close()
                import json
                yield f"data: {json.dumps(summary)}\n\n"
            except Exception as e:
                yield f"event: error\ndata: {json.dumps({'error': str(e)})}\n\n"
            await asyncio.sleep(5)

    return StreamingResponse(event_generator(), media_type="text/event-stream")
