import time
import logging
from datetime import datetime, timedelta, timezone
from typing import Tuple, Dict, Any, Optional
import httpx
from sqlalchemy.orm import Session
from sqlalchemy import func

from app.models.watchdog import WatchdogSettings, AutoRecoveryRule, AutoRecoveryIncident
from app.models.server import Server
from app.models.docker_host import DockerHost
from app.models.site_monitor import SiteMonitor
from app.services.docker_service import DockerService
from app.services.ssh_client import SSHClientService
from app.services.crypto import decrypt_secret
from app.services.alert_dispatcher import dispatch_alert_all_channels
from app.models.alert import Alert, AlertSettings
from app.config import settings

logger = logging.getLogger("devopshub.watchdog")

def get_or_create_watchdog_settings(db: Session) -> WatchdogSettings:
    """Retrieves current global watchdog settings or initializes defaults."""
    st = db.query(WatchdogSettings).first()
    if not st:
        st = WatchdogSettings(
            is_enabled=True,
            check_interval_seconds=30,
            notify_on_recovery=True,
            notify_on_failure=True
        )
        db.add(st)
        db.commit()
        db.refresh(st)
    return st

def _exec_server_cmd(server: Server, cmd: str, timeout: int = 10) -> Tuple[int, str, str]:
    """Runs a shell command on a server (local or over SSH with sudo fallback)."""
    if server.ip_address in ("127.0.0.1", "localhost", "::1", "0.0.0.0"):
        import subprocess
        try:
            res = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout)
            return res.returncode, res.stdout, res.stderr
        except Exception as e:
            return 1, "", str(e)

    # If server is known to be offline, return immediately to prevent 15s API hang
    if server.status in ("offline", "error"):
        return 1, "", f"Server '{server.name}' is currently offline. Skipping remote execution."

    if not server.encrypted_credential:
        return 1, "", "No server credentials configured"

    # Fast TCP port pre-check to prevent hanging on dropped packets
    import socket
    try:
        with socket.create_connection((server.ip_address, server.ssh_port or 22), timeout=2.0):
            pass
    except Exception as e:
        return 1, "", f"SSH port unreachable on {server.ip_address}: {e}"

    ssh_service = SSHClientService(timeout=min(timeout, 8))
    client = ssh_service._create_client()
    raw_cred = decrypt_secret(server.encrypted_credential)
    kwargs = ssh_service._prepare_auth_kwargs(server.username, server.auth_type, raw_cred)

    try:
        client.connect(hostname=server.ip_address, port=server.ssh_port, **kwargs)
        stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        code = stdout.channel.recv_exit_status()

        # Try sudo if permission denied
        if code != 0 and ("permission denied" in err.lower() or "permission denied" in out.lower()):
            stdin, stdout, stderr = client.exec_command(f"sudo -n {cmd}", timeout=timeout)
            out = stdout.read().decode("utf-8", errors="replace")
            err = stderr.read().decode("utf-8", errors="replace")
            code = stdout.channel.recv_exit_status()

        return code, out, err
    except Exception as e:
        return 1, "", str(e)
    finally:
        client.close()

def check_target_health(rule: AutoRecoveryRule, db: Session) -> Tuple[bool, str]:
    """
    Checks the real health of the target (Docker container, systemd service, or HTTP endpoint).
    Returns (is_healthy, details_or_error_message).
    """
    # 1. HTTP site monitor target
    if rule.target_type == "http_site":
        url = rule.health_url
        if not url and rule.site_monitor_id:
            mon = db.query(SiteMonitor).filter(SiteMonitor.id == rule.site_monitor_id).first()
            if mon:
                url = mon.url

        if not url:
            return False, "No URL specified for HTTP site target"

        try:
            with httpx.Client(timeout=8.0, verify=False, follow_redirects=True) as client:
                resp = client.get(url)
                if resp.status_code == rule.expected_status_code:
                    return True, f"HTTP {resp.status_code} OK"
                return False, f"HTTP {resp.status_code} != expected {rule.expected_status_code}"
        except httpx.ConnectError:
            return False, "Connection refused"
        except httpx.TimeoutException:
            return False, "HTTP probe connection timed out"
        except Exception as e:
            return False, f"HTTP check error: {str(e)}"

    # 2. Systemd Service target
    if rule.target_type == "systemd":
        server = None
        if rule.server_id:
            server = db.query(Server).filter(Server.id == rule.server_id).first()
        if not server:
            # Fallback to localhost server if exists
            server = db.query(Server).filter(Server.ip_address.in_(["127.0.0.1", "localhost"])).first()

        if not server:
            return False, f"Server (ID {rule.server_id}) not found for systemd check"

        code, out, err = _exec_server_cmd(server, f"systemctl is-active {rule.target_name}")
        state = out.strip().lower()
        if state == "active":
            # If health_url is also specified, probe it
            if rule.health_url:
                try:
                    with httpx.Client(timeout=5.0, verify=False) as client:
                        resp = client.get(rule.health_url)
                        if resp.status_code != rule.expected_status_code:
                            return False, f"systemd active but HTTP probe returned {resp.status_code}"
                except Exception as e:
                    return False, f"systemd active but HTTP probe failed: {str(e)}"
            return True, "systemd service is active"
        return False, f"systemd is-active reported '{state or err.strip() or 'inactive'}'"

    # 3. Docker Container target
    if rule.target_type == "docker":
        server = None
        if rule.server_id:
            server = db.query(Server).filter(Server.id == rule.server_id).first()

        matched = None
        docker_svc = None

        # 1. Try on specified server or default local
        try:
            docker_svc = DockerService(server=server)
            containers = docker_svc.list_containers()
            matched = next((c for c in containers if c.name == rule.target_name or c.id.startswith(rule.target_name)), None)
        except Exception as e:
            logger.debug(f"Docker check on server '{server.name if server else 'local'}' failed: {e}")

        # 2. If not matched, auto-discover container across registered remote servers
        if not matched:
            all_servers = db.query(Server).all()
            for s in all_servers:
                if (server and s.id == server.id) or s.status in ("offline", "error"):
                    continue
                try:
                    s_docker = DockerService(server=s)
                    s_containers = s_docker.list_containers()
                    found = next((c for c in s_containers if c.name == rule.target_name or c.id.startswith(rule.target_name)), None)
                    if found:
                        matched = found
                        docker_svc = s_docker
                        server = s
                        rule.server_id = s.id
                        rule.server_name = s.name
                        db.commit()
                        logger.info(f"Watchdog auto-discovered container '{rule.target_name}' on server '{s.name}' ({s.ip_address})")
                        break
                except Exception:
                    continue

        if not matched:
            return False, f"Docker container '{rule.target_name}' not found on host or any connected server"

        try:
            state = (matched.state or matched.status or "").lower()
            if "running" in state or "up" in state:
                # If health_url is provided, probe it
                if rule.health_url:
                    try:
                        with httpx.Client(timeout=5.0, verify=False) as client:
                            resp = client.get(rule.health_url)
                            if resp.status_code != rule.expected_status_code:
                                return False, f"Container running but HTTP probe returned {resp.status_code}"
                    except Exception as e:
                        return False, f"Container running but HTTP probe failed: {str(e)}"
                return True, f"Container is running ({matched.status})"
            return False, f"Container is not running (state: {matched.status or state})"
        except Exception as e:
            return False, f"Docker inspection error: {str(e)}"

    return False, f"Unknown target_type: {rule.target_type}"

def execute_recovery(rule: AutoRecoveryRule, db: Session, reason: str) -> AutoRecoveryIncident:
    """
    Executes the configured self-healing auto-restart action, verifies target health after restart,
    and logs the incident with duration and formatted summary.
    """
    now = datetime.utcnow()
    t0 = time.time()
    
    server = None
    if rule.server_id:
        server = db.query(Server).filter(Server.id == rule.server_id).first()

    # Formulate action description
    action_desc = f"{rule.action_type.capitalize()} {rule.target_type} '{rule.target_name}'"
    if server:
        action_desc += f" on {server.name}"

    incident = AutoRecoveryIncident(
        rule_id=rule.id,
        rule_name=rule.name,
        target_type=rule.target_type,
        target_name=rule.target_name,
        server_id=rule.server_id,
        server_name=server.name if server else rule.server_name,
        trigger_reason=reason,
        action_taken=action_desc,
        status="in_progress",
        created_at=now,
        log_details=""
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)

    out_log = []
    success_action = False

    try:
        # Custom command override
        if rule.action_type == "custom_command" and rule.custom_command:
            out_log.append(f"Executing custom recovery command: {rule.custom_command}")
            if server:
                code, out, err = _exec_server_cmd(server, rule.custom_command, timeout=30)
                out_log.append(f"Exit code: {code}\nStdout: {out}\nStderr: {err}")
                success_action = (code == 0)
            else:
                out_log.append("Error: No server configured to run custom command")

        # Docker restart
        elif rule.target_type == "docker":
            if not server:
                all_servers = db.query(Server).all()
                for s in all_servers:
                    if s.status in ("offline", "error"):
                        continue
                    try:
                        s_docker = DockerService(server=s)
                        if any(c.name == rule.target_name or c.id.startswith(rule.target_name) for c in s_docker.list_containers()):
                            server = s
                            rule.server_id = s.id
                            rule.server_name = s.name
                            db.commit()
                            break
                    except Exception:
                        continue
            target_host_label = server.name if server else "local machine"
            out_log.append(f"Triggering Docker {rule.action_type} on '{rule.target_name}' (host: {target_host_label})...")
            docker_svc = DockerService(server=server)
            if rule.action_type == "start":
                res = docker_svc.start_container(rule.target_name)
            else:
                res = docker_svc.restart_container(rule.target_name)
            out_log.append(f"Docker response: {res.get('message', '')} (success={res.get('success', False)})")
            success_action = res.get("success", False)

        # Systemd restart
        elif rule.target_type == "systemd":
            out_log.append(f"Triggering systemctl {rule.action_type} on '{rule.target_name}'...")
            if server:
                cmd = f"sudo -n systemctl {rule.action_type} {rule.target_name}"
                code, out, err = _exec_server_cmd(server, cmd, timeout=20)
                out_log.append(f"Exit code: {code}\nStdout: {out}\nStderr: {err}")
                success_action = (code == 0)
            else:
                out_log.append("Error: No server configured to execute systemctl")

        # HTTP Site recovery
        elif rule.target_type == "http_site":
            if rule.custom_command and server:
                code, out, err = _exec_server_cmd(server, rule.custom_command, timeout=30)
                out_log.append(f"Executed site recovery command. Exit code: {code}\nStdout: {out}\nStderr: {err}")
                success_action = (code == 0)
            elif server and rule.target_name:
                # Try restarting target_name as docker container or systemd service
                cmd = f"sudo -n systemctl restart {rule.target_name} || docker restart {rule.target_name}"
                code, out, err = _exec_server_cmd(server, cmd, timeout=20)
                out_log.append(f"Executed recovery fallback: {out} {err}")
                success_action = (code == 0)
            else:
                out_log.append(f"HTTP site monitor {rule.target_name} triggered failure alert.")
                success_action = True

    except Exception as e:
        out_log.append(f"Exception during recovery execution: {str(e)}")
        success_action = False

    # Short grace wait to let service initialize
    time.sleep(1)

    # Re-verify target health
    is_healthy, verify_msg = check_target_health(rule, db)
    out_log.append(f"Post-restart health verification: healthy={is_healthy} ({verify_msg})")

    duration = max(1, int(time.time() - t0))
    ist_tz = timezone(timedelta(hours=5, minutes=30))
    time_str = datetime.now(ist_tz).strftime("%I:%M:%S %p IST")

    if is_healthy:
        incident.status = "restarted_healthy"
        incident.summary_message = f"Service {rule.target_name} failed at {time_str} — restarted automatically, healthy after {duration}s."
        rule.last_error_message = None
        rule.last_status = "healthy"
        rule.consecutive_failures = 0
    else:
        incident.status = "restarted_unhealthy"
        incident.summary_message = f"Service {rule.target_name} failed at {time_str} — restarted automatically, but still unhealthy after {duration}s."
        rule.last_error_message = verify_msg
        rule.last_status = "unhealthy"

    incident.recovery_duration_seconds = duration
    incident.resolved_at = datetime.utcnow()
    incident.log_details = "\n".join(out_log)

    # Update rule runtime properties
    rule.last_restart_at = datetime.utcnow()
    rule.restart_count_window = (rule.restart_count_window or 0) + 1

    db.commit()

    # Dispatch notification if configured
    settings_obj = get_or_create_watchdog_settings(db)
    if (is_healthy and settings_obj.notify_on_recovery) or (not is_healthy and settings_obj.notify_on_failure):
        try:
            alert_settings = db.query(AlertSettings).first()
            if alert_settings:
                level = "info" if is_healthy else "critical"
                alert_entry = Alert(
                    server_id=rule.server_id,
                    server_name=rule.server_name,
                    alert_type="self_healing_watchdog",
                    level=level,
                    message=f"🤖 [Watchdog Auto-Recovery] {incident.summary_message}",
                    threshold=float(rule.failure_threshold),
                    metric_value=float(duration),
                    is_resolved=is_healthy,
                    created_at=datetime.utcnow()
                )
                db.add(alert_entry)
                db.commit()
                dispatch_alert_all_channels(
                    alert_settings,
                    title=f"Watchdog Auto-Recovery: {rule.name}",
                    message=alert_entry.message,
                    level=level
                )
        except Exception as e:
            logger.warning(f"Failed to dispatch watchdog alert notification: {e}")

    logger.info(f"[Watchdog] {incident.summary_message}")
    return incident

def evaluate_single_rule(rule: AutoRecoveryRule, db: Session, now: datetime):
    """Evaluates an individual rule: checks health, tracks failures, and invokes recovery if threshold met."""
    rule.last_checked_at = now

    # Reset rolling 1-hour window for restart attempts
    if not rule.window_start_at or (now - rule.window_start_at) > timedelta(hours=1):
        rule.window_start_at = now
        rule.restart_count_window = 0

    # Check if target is currently healthy
    is_healthy, msg = check_target_health(rule, db)

    if is_healthy:
        if rule.consecutive_failures > 0 or rule.last_status != "healthy":
            logger.info(f"Target '{rule.target_name}' recovered to healthy.")
        rule.consecutive_failures = 0
        rule.last_status = "healthy"
        rule.last_error_message = None
        db.commit()
        return

    # Target is unhealthy!
    rule.consecutive_failures = (rule.consecutive_failures or 0) + 1
    rule.last_status = "unhealthy"
    rule.last_error_message = msg
    db.commit()

    logger.warning(
        f"Watchdog: '{rule.target_name}' failed health check ({rule.consecutive_failures}/{rule.failure_threshold}): {msg}"
    )

    # Check if threshold reached
    if rule.consecutive_failures >= rule.failure_threshold:
        # Check max restarts in window
        if (rule.restart_count_window or 0) >= rule.max_restart_attempts:
            rule.last_status = "max_restarts_reached"
            rule.last_error_message = f"Exceeded max restart attempts ({rule.max_restart_attempts}/hr). Waiting for manual intervention."
            db.commit()
            return

        # Check cooldown
        if rule.last_restart_at:
            elapsed = (now - rule.last_restart_at).total_seconds()
            if elapsed < rule.cooldown_seconds:
                rule.last_status = "cooldown"
                remaining = int(rule.cooldown_seconds - elapsed)
                rule.last_error_message = f"In cooldown protection ({remaining}s remaining before next auto-restart). Target state: {msg}"
                db.commit()
                return

        # Trigger auto-recovery!
        execute_recovery(
            rule=rule,
            db=db,
            reason=f"Failed {rule.consecutive_failures} consecutive health checks: {msg}"
        )

def run_watchdog_cycle():
    """Runs a single monitoring tick across all active auto-recovery rules."""
    from app.database import SessionLocal
    db = SessionLocal()
    now = datetime.utcnow()
    try:
        settings_obj = get_or_create_watchdog_settings(db)
        if not settings_obj.is_enabled:
            return

        rules = db.query(AutoRecoveryRule).filter(AutoRecoveryRule.is_enabled == True).all()
        for rule in rules:
            try:
                evaluate_single_rule(rule, db, now)
            except Exception as e:
                logger.error(f"Error evaluating watchdog rule '{rule.name}' (id={rule.id}): {e}")
                db.rollback()
    except Exception as e:
        logger.error(f"Error in watchdog cycle: {e}")
    finally:
        db.close()
