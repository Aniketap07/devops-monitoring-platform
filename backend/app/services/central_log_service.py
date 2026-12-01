import re
import time
import logging
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict, Any, Tuple, Set
from concurrent.futures import ThreadPoolExecutor, as_completed

from sqlalchemy.orm import Session
from app.config import settings
from app.models.server import Server
from app.models.docker_host import DockerHost
from app.schemas.central_logs import (
    LogEntry,
    CentralLogSearchRequest,
    CentralLogSearchResponse
)
from app.services.docker_service import DockerService
from app.services.ssh_client import get_ssh_client

logger = logging.getLogger("devopshub.central_logs")

# Raw fleet log cache: (timestamp, collected_logs, active_sources_set)
_LOG_CACHE: Tuple[float, List[LogEntry], set] = (0.0, [], set())

def detect_log_level(msg: str) -> str:
    """Classifies log entry severity based on keywords and status codes."""
    m_lower = msg.lower()
    if any(k in m_lower for k in ("fatal", "panic", "emergency", "critical", "oom-killer", "sigkill")):
        return "CRITICAL"
    elif any(k in m_lower for k in ("error", "exception", "failed", "failure", "traceback", "err", "500 internal", "connection refused")):
        return "ERROR"
    elif any(k in m_lower for k in ("warn", "warning", "deprecated")):
        return "WARNING"
    return "INFO"

def parse_iso_or_now(ts_str: str) -> str:
    """Validates or normalizes timestamp string."""
    try:
        # Check standard ISO
        if "T" in ts_str:
            clean = ts_str.split(".")[0].rstrip("Z")
            return clean
    except Exception:
        pass
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")

def _filter_and_build_response(
    collected_logs: List[LogEntry],
    active_sources_set: set,
    req: CentralLogSearchRequest,
    t0: float
) -> CentralLogSearchResponse:
    filtered = collected_logs

    # Query keyword filter
    if req.query and req.query.strip():
        q = req.query.strip().lower()
        filtered = [
            l for l in filtered
            if q in l.message.lower() or q in l.source_name.lower() or q in l.server_name.lower()
        ]

    # Level filter
    if req.level and req.level.lower() != "all":
        target_lvl = req.level.upper()
        filtered = [l for l in filtered if l.level == target_lvl]

    # Server ID filter
    if req.server_id:
        filtered = [l for l in filtered if l.server_id == req.server_id]

    # Source Type filter
    if req.source_type and req.source_type.lower() != "all":
        filtered = [l for l in filtered if l.source_type.lower() == req.source_type.lower()]

    # Sort newest first
    filtered.sort(key=lambda x: x.timestamp, reverse=True)

    err_count = sum(1 for l in filtered if l.level in ("ERROR", "CRITICAL"))
    warn_count = sum(1 for l in filtered if l.level == "WARNING")
    info_count = sum(1 for l in filtered if l.level == "INFO")

    limit = max(10, min(500, req.limit))
    duration_ms = int((time.perf_counter() - t0) * 1000)

    return CentralLogSearchResponse(
        total_matched=len(filtered),
        errors_count=err_count,
        warnings_count=warn_count,
        info_count=info_count,
        logs=filtered[:limit],
        active_sources=sorted(list(active_sources_set)),
        duration_ms=duration_ms
    )

def collect_central_logs(db: Session, req: CentralLogSearchRequest) -> CentralLogSearchResponse:
    """Collects, aggregates, filters, and correlates logs across all servers and Docker containers."""
    global _LOG_CACHE
    t0 = time.perf_counter()
    now_ts = time.time()

    # Reuse recent raw fleet logs (< 30.0s) for instant responsiveness on search and filter interactions
    if (now_ts - _LOG_CACHE[0]) < 30.0 and _LOG_CACHE[1]:
        return _filter_and_build_response(list(_LOG_CACHE[1]), set(_LOG_CACHE[2]), req, t0)

    collected_logs: List[LogEntry] = []
    active_sources_set = set()

    # 1. Collect Docker Container Logs
    if req.source_type in ("all", "docker"):
        docker_hosts = db.query(DockerHost).filter(DockerHost.status == "active").all()

        for host in docker_hosts:
            if host.server and host.server.status == "offline" and not settings.DEMO_MODE:
                continue

            try:
                service = DockerService(host_url=host.host_url, server=host.server)
                containers = service.list_containers(host_id=host.id, host_name=host.name)

                # Prioritize active running containers to minimize SSH latency
                active_containers = [c for c in containers if getattr(c, "status", "").lower() == "running"]
                if not active_containers:
                    active_containers = containers[:4]
                else:
                    active_containers = active_containers[:6]

                def _fetch_container_logs(c):
                    c_name = getattr(c, "name", "").lstrip("/")
                    if req.container_name and req.container_name.lower() not in c_name.lower():
                        return []
                    try:
                        logs_res = service.get_container_logs(c.id, tail=25)
                        raw_logs = logs_res.get("logs", "") if isinstance(logs_res, dict) else str(logs_res)
                        results = []
                        for idx, line in enumerate(raw_logs.splitlines()):
                            if not line.strip():
                                continue
                            ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
                            msg = line
                            m_ts = re.match(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?[Z\+\-\d:]*)\s+(.*)$", line)
                            if m_ts:
                                ts = parse_iso_or_now(m_ts.group(1))
                                msg = m_ts.group(2)

                            lvl = detect_log_level(msg)
                            results.append(LogEntry(
                                id=f"docker-{c.id[:8]}-{idx}",
                                timestamp=ts,
                                server_id=host.server_id,
                                server_name=host.name,
                                source_type="docker",
                                source_name=c_name,
                                level=lvl,
                                message=msg,
                                raw_data={"container_id": c.id[:12], "status": getattr(c, "status", "unknown")}
                            ))
                        return results
                    except Exception as err:
                        logger.debug(f"Error fetching logs for container {c_name}: {err}")
                        return []

                with ThreadPoolExecutor(max_workers=4) as executor:
                    futures = [executor.submit(_fetch_container_logs, c) for c in active_containers]
                    for f in as_completed(futures):
                        try:
                            entries = f.result()
                            for e in entries:
                                active_sources_set.add(f"docker:{e.source_name}")
                                collected_logs.append(e)
                        except Exception:
                            pass

            except Exception as e:
                logger.debug(f"Error connecting to Docker host {host.name}: {e}")

    # 2. Collect Linux System & Web Server Logs via SSH
    if req.source_type in ("all", "system", "nginx"):
        servers = db.query(Server).all()
        if req.server_id:
            servers = [s for s in servers if s.id == req.server_id]

        for s in servers:
            is_local = s.ip_address in ("127.0.0.1", "localhost", "::1", "0.0.0.0")
            if is_local:
                # Add local engine telemetry log
                entry = LogEntry(
                    id=f"sys-{s.id}-local",
                    timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                    server_id=s.id,
                    server_name=s.name,
                    source_type="system",
                    source_name="systemd:local",
                    level="INFO",
                    message="Localhost Engine running psutil telemetry collector.",
                    raw_data={"host": s.ip_address}
                )
                collected_logs.append(entry)
                active_sources_set.add("system:local")
                continue

            if s.status == "offline" and not settings.DEMO_MODE:
                continue

            try:
                ssh = get_ssh_client(s, timeout=4)
                # Query journalctl and nginx error log concurrently
                cmd = """
                journalctl -n 35 --no-pager -o short-iso 2>/dev/null || tail -n 35 /var/log/syslog 2>/dev/null
                echo "---SEPARATOR---"
                tail -n 25 /var/log/nginx/error.log 2>/dev/null || echo ""
                """
                stdin, stdout, stderr = ssh.exec_command(cmd, timeout=12)
                out = stdout.read().decode("utf-8", errors="replace")
                ssh.close()

                sections = out.split("---SEPARATOR---")
                journal_out = sections[0].strip() if len(sections) > 0 else ""
                nginx_out = sections[1].strip() if len(sections) > 1 else ""

                # Parse journalctl entries
                if req.source_type in ("all", "system"):
                    for idx, jline in enumerate(journal_out.splitlines()):
                        if not jline.strip() or jline.startswith("-- Logs begin"):
                            continue

                        # Format: 2026-11-22T21:49:12+00:00 hostname process[pid]: message
                        m_j = re.match(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[^\s]*)\s+([^\s]+)\s+([^:]+):\s+(.*)$", jline)
                        if m_j:
                            ts = parse_iso_or_now(m_j.group(1))
                            proc = m_j.group(3)
                            msg = m_j.group(4)
                        else:
                            ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S")
                            proc = "syslog"
                            msg = jline

                        lvl = detect_log_level(msg)
                        active_sources_set.add(f"system:{proc}")

                        collected_logs.append(LogEntry(
                            id=f"sys-{s.id}-{idx}",
                            timestamp=ts,
                            server_id=s.id,
                            server_name=s.name,
                            source_type="system",
                            source_name=proc,
                            level=lvl,
                            message=msg
                        ))

                # Parse Nginx error logs
                if req.source_type in ("all", "nginx") and nginx_out:
                    for idx, nline in enumerate(nginx_out.splitlines()):
                        if not nline.strip():
                            continue
                        lvl = detect_log_level(nline)
                        active_sources_set.add("nginx:error_log")
                        collected_logs.append(LogEntry(
                            id=f"nginx-{s.id}-{idx}",
                            timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S"),
                            server_id=s.id,
                            server_name=s.name,
                            source_type="nginx",
                            source_name="nginx:error",
                            level=lvl,
                            message=nline
                        ))

            except Exception as e:
                logger.debug(f"SSH log collection failed for {s.name}: {e}")

        if collected_logs:
            _LOG_CACHE = (time.time(), list(collected_logs), set(active_sources_set))

    return _filter_and_build_response(collected_logs, active_sources_set, req, t0)
