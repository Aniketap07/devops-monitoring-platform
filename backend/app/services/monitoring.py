from datetime import datetime, timezone
import random
from typing import Dict, Any, Optional
from sqlalchemy.orm import Session

from app.models.server import Server
from app.schemas.metrics import ServerMetrics
from app.services.crypto import decrypt_secret
from app.services.ssh_client import SSHClientService
from app.services.local_metrics import get_local_system_metrics
from app.config import settings

def format_uptime(seconds: int) -> str:
    """Format seconds into human readable duration (e.g. 5d 14h 22m)."""
    if seconds <= 0:
        return "0m"
    days = seconds // 86400
    hours = (seconds % 86400) // 3600
    minutes = (seconds % 3600) // 60
    secs = seconds % 60
    
    parts = []
    if days > 0:
        parts.append(f"{days}d")
    if hours > 0 or days > 0:
        parts.append(f"{hours}h")
    parts.append(f"{minutes}m")
    if days == 0 and hours == 0:
        parts.append(f"{secs}s")
    return " ".join(parts)

class MonitoringService:
    def __init__(self, db: Session):
        self.db = db
        self.ssh_service = SSHClientService(timeout=settings.SSH_DEFAULT_TIMEOUT)

    def is_local_host(self, ip_address: str) -> bool:
        ip_clean = ip_address.strip().lower()
        return ip_clean in ("127.0.0.1", "localhost", "::1", "0.0.0.0")

    def get_server_metrics(self, server: Server) -> ServerMetrics:
        """
        Collects metrics for a given server:
        1. If local host, uses psutil for 100% accurate system metrics.
        2. Otherwise, attempts SSH connection with timeout.
        3. If SSH fails and DEMO_MODE is true, falls back to simulated metrics with is_simulated=True.
        4. If SSH fails and DEMO_MODE is false, marks server as offline and raises or returns offline metric.
        """
        now = datetime.now(timezone.utc)
        metrics_data: Optional[Dict[str, Any]] = None
        is_simulated = False
        details = None

        if self.is_local_host(server.ip_address):
            # Local server monitoring via psutil
            try:
                metrics_data = get_local_system_metrics()
                server.status = "online"
                server.status_message = "Local host monitoring via psutil"
                details = "Real-time metrics collected locally via psutil"
            except Exception as e:
                details = f"Failed to sample local metrics: {str(e)}"

        if not metrics_data:
            # Remote SSH monitoring
            raw_credential = None
            if server.encrypted_credential:
                try:
                    raw_credential = decrypt_secret(server.encrypted_credential)
                except Exception as e:
                    server.status = "error"
                    server.status_message = f"Credential decryption error: {str(e)}"
                    self.db.commit()

            try:
                metrics_data = self.ssh_service.collect_remote_metrics(
                    ip_address=server.ip_address,
                    ssh_port=server.ssh_port,
                    username=server.username,
                    auth_type=server.auth_type,
                    credential=raw_credential
                )
                server.status = "online"
                server.status_message = "SSH connection active"
                details = f"Real-time metrics collected via SSH ({server.username}@{server.ip_address}:{server.ssh_port})"
            except Exception as ssh_err:
                error_msg = str(ssh_err)
                if settings.DEMO_MODE:
                    # Provide realistic simulated metrics in demo mode so user can evaluate UI
                    is_simulated = True
                    details = f"SSH unavailable ({error_msg}). Serving realistic simulated telemetry (DEMO_MODE=active)."
                    server.status = "online"
                    server.status_message = "Demo telemetry active (SSH unreachable)"
                    metrics_data = self._generate_simulated_metrics(server)
                else:
                    server.status = "offline"
                    server.status_message = f"SSH unreachable: {error_msg}"
                    self.db.commit()
                    return ServerMetrics(
                        server_id=server.id,
                        server_name=server.name,
                        status="offline",
                        cpu_percent=0.0,
                        ram_percent=0.0,
                        ram_used_mb=0.0,
                        ram_total_mb=server.total_ram_mb or 4096.0,
                        disk_percent=0.0,
                        disk_used_gb=0.0,
                        disk_total_gb=server.total_disk_gb or 50.0,
                        swap_percent=0.0,
                        swap_used_mb=0.0,
                        swap_total_mb=0.0,
                        uptime_seconds=0,
                        uptime_formatted="Offline",
                        os_info=server.os_info or "Linux Server",
                        timestamp=now,
                        is_simulated=False,
                        details=f"SSH Connection Failed: {error_msg}"
                    )

        # Update server database model with latest snapshot
        server.last_cpu_percent = metrics_data["cpu_percent"]
        server.last_ram_percent = metrics_data["ram_percent"]
        server.last_disk_percent = metrics_data["disk_percent"]
        server.last_swap_percent = metrics_data["swap_percent"]
        server.uptime_seconds = metrics_data["uptime_seconds"]
        server.os_info = metrics_data["os_info"]
        server.total_ram_mb = metrics_data["ram_total_mb"]
        server.total_disk_gb = metrics_data["disk_total_gb"]
        server.last_checked_at = now
        self.db.commit()
        self.db.refresh(server)

        return ServerMetrics(
            server_id=server.id,
            server_name=server.name,
            status=server.status,
            cpu_percent=metrics_data["cpu_percent"],
            ram_percent=metrics_data["ram_percent"],
            ram_used_mb=metrics_data["ram_used_mb"],
            ram_total_mb=metrics_data["ram_total_mb"],
            disk_percent=metrics_data["disk_percent"],
            disk_used_gb=metrics_data["disk_used_gb"],
            disk_total_gb=metrics_data["disk_total_gb"],
            swap_percent=metrics_data["swap_percent"],
            swap_used_mb=metrics_data["swap_used_mb"],
            swap_total_mb=metrics_data["swap_total_mb"],
            uptime_seconds=metrics_data["uptime_seconds"],
            uptime_formatted=format_uptime(metrics_data["uptime_seconds"]),
            os_info=metrics_data["os_info"],
            load_average=metrics_data.get("load_average", [0.42, 0.38, 0.35]),
            timestamp=now,
            is_simulated=is_simulated,
            details=details
        )

    def _generate_simulated_metrics(self, server: Server) -> Dict[str, Any]:
        """Generates steady, realistic fluctuating metrics for demo/development evaluation."""
        base_cpu = server.last_cpu_percent if server.last_cpu_percent else 22.0
        cpu_val = max(3.0, min(95.0, round(base_cpu + random.uniform(-4.0, 4.0), 1)))
        
        base_ram = server.last_ram_percent if server.last_ram_percent else 48.0
        ram_val = max(10.0, min(95.0, round(base_ram + random.uniform(-1.5, 1.5), 1)))

        total_ram = server.total_ram_mb or 8192.0
        used_ram = round((ram_val / 100.0) * total_ram, 1)

        total_disk = server.total_disk_gb or 80.0
        used_disk = round(total_disk * 0.45, 1)
        disk_val = round((used_disk / total_disk) * 100, 1)

        swap_total = 2048.0
        swap_used = round(swap_total * 0.08, 1)

        uptime = server.uptime_seconds if server.uptime_seconds else 86400 * 14 + 7200
        uptime += 10 # add tick

        return {
            "cpu_percent": cpu_val,
            "ram_percent": ram_val,
            "ram_used_mb": used_ram,
            "ram_total_mb": total_ram,
            "disk_percent": disk_val,
            "disk_used_gb": used_disk,
            "disk_total_gb": total_disk,
            "swap_percent": round((swap_used / swap_total) * 100, 1),
            "swap_used_mb": swap_used,
            "swap_total_mb": swap_total,
            "uptime_seconds": uptime,
            "os_info": server.os_info or "Ubuntu 24.04.1 LTS (Linux 6.8.0-generic)",
            "load_average": [round(cpu_val / 30.0, 2), round(cpu_val / 35.0, 2), round(cpu_val / 40.0, 2)]
        }
