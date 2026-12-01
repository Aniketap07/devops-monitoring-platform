import psutil
import platform
import time
from typing import Dict, Any

def get_local_system_metrics() -> Dict[str, Any]:
    """Collects real system resource metrics using psutil."""
    cpu_percent = psutil.cpu_percent(interval=0.2)
    mem = psutil.virtual_memory()
    swap = psutil.swap_memory()
    
    # Disk usage for root/primary partition
    try:
        disk_path = "C:\\" if platform.system() == "Windows" else "/"
        disk = psutil.disk_usage(disk_path)
        disk_total_gb = round(disk.total / (1024 ** 3), 1)
        disk_used_gb = round(disk.used / (1024 ** 3), 1)
        disk_percent = disk.percent
    except Exception:
        disk_total_gb = 100.0
        disk_used_gb = 20.0
        disk_percent = 20.0

    boot_time = psutil.boot_time()
    uptime_seconds = int(time.time() - boot_time)

    # OS Info
    os_info = f"{platform.system()} {platform.release()} ({platform.machine()})"

    # Load average if supported (Unix)
    load_avg = [0.0, 0.0, 0.0]
    if hasattr(psutil, "getloadavg"):
        try:
            load_avg = list(psutil.getloadavg())
        except Exception:
            pass

    return {
        "cpu_percent": float(cpu_percent),
        "ram_percent": float(mem.percent),
        "ram_used_mb": round(mem.used / (1024 ** 2), 1),
        "ram_total_mb": round(mem.total / (1024 ** 2), 1),
        "disk_percent": float(disk_percent),
        "disk_used_gb": disk_used_gb,
        "disk_total_gb": disk_total_gb,
        "swap_percent": float(swap.percent),
        "swap_used_mb": round(swap.used / (1024 ** 2), 1),
        "swap_total_mb": round(swap.total / (1024 ** 2), 1),
        "uptime_seconds": uptime_seconds,
        "os_info": os_info,
        "load_average": load_avg
    }
