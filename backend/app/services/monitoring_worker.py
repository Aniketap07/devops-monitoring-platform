import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models.server import Server, ServerMetricHistory
from app.models.alert import Alert, AlertSettings
from app.services.local_metrics import get_local_system_metrics
from app.services.crypto import decrypt_secret
from app.services.ssh_client import SSHClientService
from app.services.alert_dispatcher import dispatch_alert_all_channels

logger = logging.getLogger("devopshub.monitoring_worker")

def is_localhost(ip: str) -> bool:
    clean = (ip or "").strip().lower()
    return clean in ("127.0.0.1", "localhost", "::1", "0.0.0.0")

def sample_server_metrics(db: Session, server: Server, now: datetime):
    """Samples real live metrics from a single server and persists to history."""
    if is_localhost(server.ip_address):
        # Local system collection via psutil
        try:
            m = get_local_system_metrics()
            server.status = "online"
            server.status_message = "Local host monitoring via psutil"
            server.last_heartbeat_at = now
            server.last_checked_at = now

            server.last_cpu_percent = m.get("cpu_percent", 0.0)
            server.last_ram_percent = m.get("ram_percent", 0.0)
            server.last_disk_percent = m.get("disk_percent", 0.0)
            server.last_swap_percent = m.get("swap_percent", 0.0)
            server.uptime_seconds = m.get("uptime_seconds", 0)

            # Record history
            hist = ServerMetricHistory(
                server_id=server.id,
                timestamp=now,
                cpu_percent=m.get("cpu_percent", 0.0),
                ram_percent=m.get("ram_percent", 0.0),
                ram_used_mb=m.get("ram_used_mb"),
                ram_total_mb=m.get("ram_total_mb"),
                disk_percent=m.get("disk_percent", 0.0),
                disk_used_gb=m.get("disk_used_gb"),
                disk_total_gb=m.get("disk_total_gb"),
                net_in_kbps=0.0,
                net_out_kbps=0.0,
                load_1m=m.get("load_average", [0.0])[0] if m.get("load_average") else 0.0
            )
            db.add(hist)
            return True
        except Exception as e:
            logger.warning(f"Failed to sample local metrics: {e}")
            return False

    # For remote servers: check if agent recently reported (within timeout)
    timeout_threshold = server.heartbeat_timeout_seconds or 60
    if server.last_heartbeat_at:
        # Normalize timezone
        last_hb = server.last_heartbeat_at
        if last_hb.tzinfo is None:
            last_hb = last_hb.replace(tzinfo=timezone.utc)
        age_seconds = (now - last_hb).total_seconds()
        if age_seconds <= timeout_threshold:
            # Server is reporting actively via agent!
            server.status = "online"
            return True

    # Dual reachability probe for remote servers: ICMP Ping + TCP SSH Port check
    from app.services.network_monitor_service import run_local_ping
    import socket

    def _probe_tcp_port(ip: str, port: int, timeout: float = 2.0) -> bool:
        try:
            with socket.create_connection((ip, port), timeout=timeout):
                return True
        except Exception:
            return False

    is_ping_ok = False
    ping_latency_ms: Optional[float] = None
    try:
        ping_res = run_local_ping(server.ip_address, count=2, timeout_sec=1)
        if ping_res and ping_res.is_alive:
            is_ping_ok = True
            ping_latency_ms = ping_res.rtt_avg_ms
    except Exception:
        pass

    target_port = server.ssh_port or 22
    port_open = _probe_tcp_port(server.ip_address, target_port, timeout=2.0)

    # If no recent agent heartbeat, try SSH polling if credential is configured
    if server.encrypted_credential:
        try:
            raw_cred = decrypt_secret(server.encrypted_credential)
            ssh = SSHClientService(timeout=15)
            metrics = ssh.collect_remote_metrics(
                ip_address=server.ip_address,
                ssh_port=server.ssh_port,
                username=server.username,
                auth_type=server.auth_type,
                credential=raw_cred
            )

            server.status = "online"
            ping_badge = f"Ping {ping_latency_ms:.1f}ms" if ping_latency_ms is not None else "Ping OK"
            server.status_message = f"Online • {ping_badge} • SSH Verified"
            server.last_heartbeat_at = now
            server.last_checked_at = now

            server.os_info = metrics.get("os_info") or server.os_info
            server.last_cpu_percent = metrics.get("cpu_percent", 0.0)
            server.last_ram_percent = metrics.get("ram_percent", 0.0)
            server.last_disk_percent = metrics.get("disk_percent", 0.0)
            server.last_swap_percent = metrics.get("swap_percent", 0.0)
            server.uptime_seconds = metrics.get("uptime_seconds", 0)

            if metrics.get("ram_total_mb"):
                server.total_ram_mb = metrics.get("ram_total_mb")
            if metrics.get("disk_total_gb"):
                server.total_disk_gb = metrics.get("disk_total_gb")

            load_avg = metrics.get("load_average", [0.0, 0.0, 0.0])
            server.load_1m = load_avg[0] if len(load_avg) > 0 else 0.0
            server.load_5m = load_avg[1] if len(load_avg) > 1 else 0.0
            server.load_15m = load_avg[2] if len(load_avg) > 2 else 0.0

            # Record history
            hist = ServerMetricHistory(
                server_id=server.id,
                timestamp=now,
                cpu_percent=metrics.get("cpu_percent", 0.0),
                ram_percent=metrics.get("ram_percent", 0.0),
                ram_used_mb=metrics.get("ram_used_mb"),
                ram_total_mb=metrics.get("ram_total_mb"),
                disk_percent=metrics.get("disk_percent", 0.0),
                disk_used_gb=metrics.get("disk_used_gb"),
                disk_total_gb=metrics.get("disk_total_gb"),
                net_in_kbps=0.0,
                net_out_kbps=0.0,
                load_1m=server.load_1m
            )
            db.add(hist)
            return True
        except Exception as ssh_err:
            logger.warning(f"SSH metrics poll failed for {server.name} ({server.ip_address}): {ssh_err}")
            if is_ping_ok or port_open:
                server.status = "online"
                ping_badge = f"Ping {ping_latency_ms:.1f}ms" if ping_latency_ms is not None else "Ping OK"
                port_badge = f"Port {target_port} open" if port_open else "Port closed"
                server.status_message = f"Host alive ({ping_badge}, {port_badge}) • SSH polling: {str(ssh_err)[:35]}"
                server.last_checked_at = now
                return True
            else:
                server.status = "offline"
                server.status_message = f"Host unreachable (Ping failed & SSH failed: {str(ssh_err)[:40]})"
                server.last_checked_at = now
                return False
    else:
        # No credentials and no agent report: evaluate based on Ping and TCP Port
        if is_ping_ok or port_open:
            server.status = "online"
            ping_badge = f"Ping {ping_latency_ms:.1f}ms" if ping_latency_ms is not None else "Ping OK"
            port_badge = f"Port {target_port} open" if port_open else "Port closed"
            server.status_message = f"Host alive ({ping_badge}, {port_badge}) • No SSH credentials"
            server.last_checked_at = now
            return True
        else:
            server.status = "offline"
            server.status_message = "Host unreachable (Ping & Port 22 failed, no agent heartbeat)"
            server.last_checked_at = now
            return False

def evaluate_server_alerts(db: Session, server: Server):
    """Manages offline alerts and threshold alerts cleanly with deduplication."""
    # 1. Server Offline Alert Handling
    if server.status in ("offline", "error"):
        existing_offline = db.query(Alert).filter(
            Alert.server_id == server.id,
            Alert.alert_type == "offline",
            Alert.is_resolved == False
        ).first()

        if not existing_offline:
            alert = Alert(
                server_id=server.id,
                server_name=server.name,
                alert_type="offline",
                level="critical",
                message=f"Server '{server.name}' ({server.ip_address}) is unreachable: {server.status_message or 'offline'}",
                metric_value=0.0,
                threshold=0.0,
                is_resolved=False,
                created_at=datetime.utcnow()
            )
            db.add(alert)
            db.flush()
            settings_rec = db.query(AlertSettings).first()
            if settings_rec:
                dispatch_alert_all_channels(settings_rec, f"Alert: {alert.server_name}", alert.message, alert.level)
    elif server.status == "online":
        # Resolve any active offline alert
        active_offline = db.query(Alert).filter(
            Alert.server_id == server.id,
            Alert.alert_type == "offline",
            Alert.is_resolved == False
        ).first()
        if active_offline:
            active_offline.is_resolved = True
            active_offline.resolved_at = datetime.utcnow()

    # 2. Resource Threshold Alerts (if online)
    if server.status == "online":
        settings_rec = db.query(AlertSettings).first()
        if settings_rec and settings_rec.is_enabled:
            now = datetime.utcnow()

            # CPU Sustained Breach Check
            cpu_duration = settings_rec.cpu_duration_seconds if settings_rec.cpu_duration_seconds is not None else 60
            if server.last_cpu_percent is not None and server.last_cpu_percent >= settings_rec.cpu_threshold:
                if server.cpu_high_since is None:
                    server.cpu_high_since = now
                
                elapsed_cpu = (now - server.cpu_high_since).total_seconds()
                if elapsed_cpu >= cpu_duration:
                    existing_cpu = db.query(Alert).filter(
                        Alert.server_id == server.id,
                        Alert.alert_type == "cpu",
                        Alert.is_resolved == False
                    ).first()
                    if not existing_cpu:
                        dur_str = f" sustained for {int(elapsed_cpu)}s" if cpu_duration > 0 else ""
                        alert = Alert(
                            server_id=server.id,
                            server_name=server.name,
                            alert_type="cpu",
                            level="warning" if server.last_cpu_percent < 95.0 else "critical",
                            message=f"High CPU utilization on {server.name}: {server.last_cpu_percent}% (Threshold: {settings_rec.cpu_threshold}%{dur_str})",
                            metric_value=server.last_cpu_percent,
                            threshold=settings_rec.cpu_threshold,
                            is_resolved=False,
                            created_at=now
                        )
                        db.add(alert)
                        db.flush()
                        dispatch_alert_all_channels(settings_rec, f"CPU Alert: {alert.server_name}", alert.message, alert.level)
            else:
                server.cpu_high_since = None
                existing_cpu = db.query(Alert).filter(
                    Alert.server_id == server.id,
                    Alert.alert_type == "cpu",
                    Alert.is_resolved == False
                ).first()
                if existing_cpu:
                    existing_cpu.is_resolved = True
                    existing_cpu.resolved_at = now

            # RAM Sustained Breach Check
            ram_duration = settings_rec.ram_duration_seconds if settings_rec.ram_duration_seconds is not None else 60
            if server.last_ram_percent is not None and server.last_ram_percent >= settings_rec.ram_threshold:
                if server.ram_high_since is None:
                    server.ram_high_since = now
                
                elapsed_ram = (now - server.ram_high_since).total_seconds()
                if elapsed_ram >= ram_duration:
                    existing_ram = db.query(Alert).filter(
                        Alert.server_id == server.id,
                        Alert.alert_type == "ram",
                        Alert.is_resolved == False
                    ).first()
                    if not existing_ram:
                        dur_str = f" sustained for {int(elapsed_ram)}s" if ram_duration > 0 else ""
                        alert = Alert(
                            server_id=server.id,
                            server_name=server.name,
                            alert_type="ram",
                            level="warning" if server.last_ram_percent < 95.0 else "critical",
                            message=f"High Memory utilization on {server.name}: {server.last_ram_percent}% (Threshold: {settings_rec.ram_threshold}%{dur_str})",
                            metric_value=server.last_ram_percent,
                            threshold=settings_rec.ram_threshold,
                            is_resolved=False,
                            created_at=now
                        )
                        db.add(alert)
                        db.flush()
                        dispatch_alert_all_channels(settings_rec, f"RAM Alert: {alert.server_name}", alert.message, alert.level)
            else:
                server.ram_high_since = None
                existing_ram = db.query(Alert).filter(
                    Alert.server_id == server.id,
                    Alert.alert_type == "ram",
                    Alert.is_resolved == False
                ).first()
                if existing_ram:
                    existing_ram.is_resolved = True
                    existing_ram.resolved_at = now

            # Disk Sustained Breach Check
            disk_duration = settings_rec.disk_duration_seconds if settings_rec.disk_duration_seconds is not None else 120
            if server.last_disk_percent is not None and server.last_disk_percent >= settings_rec.disk_threshold:
                if server.disk_high_since is None:
                    server.disk_high_since = now
                
                elapsed_disk = (now - server.disk_high_since).total_seconds()
                if elapsed_disk >= disk_duration:
                    existing_disk = db.query(Alert).filter(
                        Alert.server_id == server.id,
                        Alert.alert_type == "disk",
                        Alert.is_resolved == False
                    ).first()
                    if not existing_disk:
                        dur_str = f" sustained for {int(elapsed_disk)}s" if disk_duration > 0 else ""
                        alert = Alert(
                            server_id=server.id,
                            server_name=server.name,
                            alert_type="disk",
                            level="critical",
                            message=f"Storage volume nearly full on {server.name}: {server.last_disk_percent}% (Threshold: {settings_rec.disk_threshold}%{dur_str})",
                            metric_value=server.last_disk_percent,
                            threshold=settings_rec.disk_threshold,
                            is_resolved=False,
                            created_at=now
                        )
                        db.add(alert)
                        db.flush()
                        dispatch_alert_all_channels(settings_rec, f"Disk Alert: {alert.server_name}", alert.message, alert.level)
            else:
                server.disk_high_since = None
                existing_disk = db.query(Alert).filter(
                    Alert.server_id == server.id,
                    Alert.alert_type == "disk",
                    Alert.is_resolved == False
                ).first()
                if existing_disk:
                    existing_disk.is_resolved = True
                    existing_disk.resolved_at = now

def prune_old_metrics(db: Session, now: datetime):
    """
    Deletes historical telemetry, site check logs, and resolved alerts older than retention period.
    Also checkpoints SQLite WAL to keep database operations fast and compact.
    """
    from sqlalchemy import text
    from app.models.site_monitor import SiteCheckLog
    cutoff_14d = now - timedelta(days=14)
    cutoff_30d = now - timedelta(days=30)

    try:
        # 1. Prune server metrics older than 14 days
        del_metrics = db.query(ServerMetricHistory).filter(ServerMetricHistory.timestamp < cutoff_14d).delete(synchronize_session=False)

        # 2. Prune site check logs older than 14 days
        del_site_logs = db.query(SiteCheckLog).filter(SiteCheckLog.checked_at < cutoff_14d).delete(synchronize_session=False)

        # 3. Prune resolved alerts older than 30 days
        del_alerts = db.query(Alert).filter(Alert.is_resolved == True, Alert.created_at < cutoff_30d).delete(synchronize_session=False)

        db.commit()

        if (del_metrics + del_site_logs + del_alerts) > 0:
            logger.info(f"Database retention cleanup: pruned {del_metrics} metrics, {del_site_logs} site logs, {del_alerts} resolved alerts.")

        # 4. Checkpoint SQLite WAL
        try:
            db.execute(text("PRAGMA wal_checkpoint(PASSIVE);"))
        except Exception:
            pass

    except Exception as e:
        logger.warning(f"Database retention pruning error: {e}")
        try:
            db.rollback()
        except Exception:
            pass

def run_monitoring_cycle():
    """Runs a single monitoring tick across all registered servers."""
    db = SessionLocal()
    now = datetime.now(timezone.utc)
    try:
        servers = db.query(Server).all()
        for server in servers:
            try:
                sample_server_metrics(db, server, now)
                evaluate_server_alerts(db, server)
            except Exception as e:
                logger.error(f"Error sampling server id {server.id} ({server.name}): {e}")

        # Prune old records once a day
        if now.minute == 0 and now.second < 20:
            prune_old_metrics(db, now)

        db.commit()
    except Exception as e:
        logger.error(f"Error in monitoring cycle: {e}")
        db.rollback()
    finally:
        db.close()

async def central_monitoring_background_worker():
    """Continuous asyncio background daemon executing monitoring loops every 15s."""
    logger.info("DevOpsHub Central Monitoring & Alert Engine worker started.")
    # Run first sample immediately
    await asyncio.sleep(2)
    while True:
        try:
            await asyncio.to_thread(run_monitoring_cycle)
        except asyncio.CancelledError:
            logger.info("Monitoring worker received cancellation.")
            break
        except Exception as e:
            logger.error(f"Unexpected monitoring worker loop exception: {e}")

        await asyncio.sleep(15)
