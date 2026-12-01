#!/usr/bin/env python3
"""
DevOpsHub Lightweight Monitoring Agent
Self-contained, low-overhead monitoring daemon for Linux/Ubuntu servers.
Dependencies: Python 3.6+ standard library only (No external pip modules required).
Resource footprint: < 15MB RAM, < 0.2% CPU.
"""

import os
import sys
import time
import json
import socket
import urllib.request
import urllib.error
import subprocess
from datetime import datetime, timezone

AGENT_VERSION = "1.2.0"

# Configuration loaded from environment or config file
CONFIG = {
    "server_url": os.environ.get("DEVOPSHUB_SERVER_URL", "http://localhost:8000"),
    "agent_token": os.environ.get("DEVOPSHUB_AGENT_TOKEN", ""),
    "interval_seconds": int(os.environ.get("DEVOPSHUB_INTERVAL_SECONDS", "15")),
    "check_docker": os.environ.get("DEVOPSHUB_CHECK_DOCKER", "true").lower() == "true",
    "services_to_check": os.environ.get(
        "DEVOPSHUB_SERVICES", "nginx,apache2,mysql,mariadb,postgresql,docker,ssh,sshd,redis,redis-server"
    ).split(",")
}

class SystemMetricsCollector:
    def __init__(self):
        self.prev_cpu_times = None
        self.prev_net_bytes = None
        self.prev_net_time = None

    def get_hostname(self) -> str:
        return socket.gethostname()

    def get_ip_address(self) -> str:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            ip = s.getsockname()[0]
            s.close()
            return ip
        except Exception:
            return "127.0.0.1"

    def get_os_info(self) -> str:
        if os.path.exists("/etc/os-release"):
            try:
                with open("/etc/os-release", "r") as f:
                    data = {}
                    for line in f:
                        if "=" in line:
                            k, v = line.strip().split("=", 1)
                            data[k] = v.strip('"')
                    return data.get("PRETTY_NAME", f"{data.get('NAME', 'Linux')} {data.get('VERSION_ID', '')}")
            except Exception:
                pass
        return "Linux " + os.uname().release

    def get_uptime_seconds(self) -> int:
        try:
            with open("/proc/uptime", "r") as f:
                return int(float(f.readline().split()[0]))
        except Exception:
            return 0

    def get_load_average(self) -> list:
        try:
            with open("/proc/loadavg", "r") as f:
                parts = f.readline().split()
                return [float(parts[0]), float(parts[1]), float(parts[2])]
        except Exception:
            return [0.0, 0.0, 0.0]

    def get_cpu_percent(self) -> float:
        try:
            with open("/proc/stat", "r") as f:
                cpu_line = f.readline()
                parts = [float(x) for x in cpu_line.split()[1:]]
                idle = parts[3] + (parts[4] if len(parts) > 4 else 0)
                total = sum(parts)

            if not self.prev_cpu_times:
                self.prev_cpu_times = (idle, total)
                time.sleep(0.1)
                return self.get_cpu_percent()

            prev_idle, prev_total = self.prev_cpu_times
            self.prev_cpu_times = (idle, total)

            diff_idle = idle - prev_idle
            diff_total = total - prev_total
            if diff_total > 0:
                pct = (1.0 - (diff_idle / diff_total)) * 100.0
                return round(max(0.0, min(100.0, pct)), 1)
        except Exception:
            pass
        return 0.0

    def get_memory_info(self) -> dict:
        total_kb = 0
        avail_kb = 0
        free_kb = 0
        buffers_kb = 0
        cached_kb = 0

        try:
            with open("/proc/meminfo", "r") as f:
                for line in f:
                    parts = line.split(":")
                    if len(parts) == 2:
                        k = parts[0].strip()
                        v = int(parts[1].strip().split()[0])
                        if k == "MemTotal": total_kb = v
                        elif k == "MemAvailable": avail_kb = v
                        elif k == "MemFree": free_kb = v
                        elif k == "Buffers": buffers_kb = v
                        elif k == "Cached": cached_kb = v

            if avail_kb == 0:
                avail_kb = free_kb + buffers_kb + cached_kb

            used_kb = max(0, total_kb - avail_kb)
            total_mb = round(total_kb / 1024.0, 1)
            used_mb = round(used_kb / 1024.0, 1)
            percent = round((used_kb / total_kb * 100.0) if total_kb > 0 else 0.0, 1)

            return {
                "total_mb": total_mb,
                "used_mb": used_mb,
                "available_mb": round(avail_kb / 1024.0, 1),
                "percent": percent
            }
        except Exception:
            return {"total_mb": 0.0, "used_mb": 0.0, "available_mb": 0.0, "percent": 0.0}

    def get_disk_info(self) -> dict:
        try:
            st = os.statvfs("/")
            total_bytes = st.f_blocks * st.f_frsize
            free_bytes = st.f_bavail * st.f_frsize
            used_bytes = total_bytes - free_bytes

            total_gb = round(total_bytes / (1024 ** 3), 1)
            used_gb = round(used_bytes / (1024 ** 3), 1)
            percent = round((used_bytes / total_bytes * 100.0) if total_bytes > 0 else 0.0, 1)

            return {
                "total_gb": total_gb,
                "used_gb": used_gb,
                "available_gb": round(free_bytes / (1024 ** 3), 1),
                "percent": percent
            }
        except Exception:
            return {"total_gb": 0.0, "used_gb": 0.0, "available_gb": 0.0, "percent": 0.0}

    def get_network_rates(self) -> tuple:
        """Calculate network rx and tx in KB/s"""
        now = time.time()
        rx_total = 0
        tx_total = 0

        try:
            with open("/proc/net/dev", "r") as f:
                lines = f.readlines()[2:]
                for line in lines:
                    parts = line.split(":")
                    if len(parts) == 2:
                        iface = parts[0].strip()
                        if iface == "lo": continue
                        vals = parts[1].split()
                        rx_total += int(vals[0])
                        tx_total += int(vals[8])

            if self.prev_net_bytes is None or self.prev_net_time is None:
                self.prev_net_bytes = (rx_total, tx_total)
                self.prev_net_time = now
                return 0.0, 0.0

            dt = max(0.1, now - self.prev_net_time)
            rx_rate = max(0.0, (rx_total - self.prev_net_bytes[0]) / 1024.0 / dt)
            tx_rate = max(0.0, (tx_total - self.prev_net_bytes[1]) / 1024.0 / dt)

            self.prev_net_bytes = (rx_total, tx_total)
            self.prev_net_time = now
            return round(rx_rate, 1), round(tx_rate, 1)
        except Exception:
            return 0.0, 0.0

    def get_cpu_temp(self) -> float:
        thermal_dirs = ["/sys/class/thermal/thermal_zone0/temp", "/sys/class/hwmon/hwmon0/temp1_input"]
        for path in thermal_dirs:
            if os.path.exists(path):
                try:
                    with open(path, "r") as f:
                        return round(float(f.read().strip()) / 1000.0, 1)
                except Exception:
                    pass
        return None

    def check_services(self, service_names: list) -> dict:
        results = {}
        for svc in service_names:
            svc_clean = svc.strip()
            if not svc_clean: continue
            try:
                cmd = ["systemctl", "is-active", svc_clean]
                res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=3)
                state = res.stdout.strip().lower()
                results[svc_clean] = state
            except Exception:
                results[svc_clean] = "unknown"
        return results

    def check_docker(self) -> dict:
        """Check local docker daemon and container counts"""
        info = {
            "installed": False,
            "running": False,
            "total_containers": 0,
            "running_containers": 0,
            "stopped_containers": 0
        }
        try:
            # Check if docker binary exists
            if not os.path.exists("/usr/bin/docker") and not os.path.exists("/usr/local/bin/docker"):
                return info
            info["installed"] = True

            cmd = ["docker", "ps", "-a", "--format", "{{.ID}}\t{{.State}}"]
            res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=5)
            if res.returncode == 0:
                info["running"] = True
                lines = [l.strip() for l in res.stdout.splitlines() if l.strip()]
                info["total_containers"] = len(lines)
                running = sum(1 for l in lines if "\trunning" in l)
                info["running_containers"] = running
                info["stopped_containers"] = len(lines) - running
        except Exception:
            pass
        return info

def send_heartbeat(collector: SystemMetricsCollector):
    url = f"{CONFIG['server_url'].rstrip('/')}/api/agent/heartbeat"
    token = CONFIG["agent_token"]
    if not token:
        print("[DevOpsHub Agent] ERROR: No DEVOPSHUB_AGENT_TOKEN configured. Exiting loop.")
        return False

    mem = collector.get_memory_info()
    disk = collector.get_disk_info()
    rx_kbps, tx_kbps = collector.get_network_rates()
    load = collector.get_load_average()

    payload = {
        "agent_token": token,
        "agent_version": AGENT_VERSION,
        "hostname": collector.get_hostname(),
        "ip_address": collector.get_ip_address(),
        "os_info": collector.get_os_info(),
        "uptime_seconds": collector.get_uptime_seconds(),
        "cpu_percent": collector.get_cpu_percent(),
        "ram_percent": mem["percent"],
        "ram_used_mb": mem["used_mb"],
        "ram_total_mb": mem["total_mb"],
        "disk_percent": disk["percent"],
        "disk_used_gb": disk["used_gb"],
        "disk_total_gb": disk["total_gb"],
        "net_in_kbps": rx_kbps,
        "net_out_kbps": tx_kbps,
        "load_1m": load[0],
        "load_5m": load[1],
        "load_15m": load[2],
        "cpu_temp": collector.get_cpu_temp(),
        "services": collector.check_services(CONFIG["services_to_check"]),
        "docker": collector.check_docker() if CONFIG["check_docker"] else None,
        "timestamp": datetime.now(timezone.utc).isoformat()
    }

    req = urllib.request.Request(
        url=url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
            "User-Agent": f"DevOpsHub-Agent/{AGENT_VERSION}"
        },
        method="POST"
    )

    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status in (200, 201):
                return True
    except urllib.error.HTTPError as e:
        print(f"[DevOpsHub Agent] HTTP Error {e.code}: {e.reason}")
    except Exception as e:
        print(f"[DevOpsHub Agent] Connection failed: {e}")
    return False

def main():
    print(f"==================================================")
    print(f" DevOpsHub Monitoring Agent v{AGENT_VERSION}")
    print(f" Target Server: {CONFIG['server_url']}")
    print(f" Interval:      {CONFIG['interval_seconds']}s")
    print(f" Token:         {CONFIG['agent_token'][:8]}..." if CONFIG['agent_token'] else "Token: None")
    print(f"==================================================")

    collector = SystemMetricsCollector()
    
    consecutive_failures = 0
    while True:
        try:
            success = send_heartbeat(collector)
            if success:
                consecutive_failures = 0
            else:
                consecutive_failures += 1
                backoff = min(60, CONFIG["interval_seconds"] * min(consecutive_failures, 4))
                print(f"[DevOpsHub Agent] Retrying in {backoff}s...")
                time.sleep(backoff)
                continue
        except Exception as e:
            print(f"[DevOpsHub Agent] Loop exception: {e}")
            time.sleep(5)

        time.sleep(CONFIG["interval_seconds"])

if __name__ == "__main__":
    main()
