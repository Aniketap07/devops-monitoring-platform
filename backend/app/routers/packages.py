from app.dependencies.auth import require_permission
import time
import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.server_extended import (
    PackageItem,
    PackageUpgradeCheckResponse,
    PackageUpgradeRunResponse
)
from app.services.ssh_client import get_ssh_client

logger = logging.getLogger("devopshub.packages")
router = APIRouter(prefix="/servers", tags=["Package Manager"], dependencies=[Depends(require_permission("servers", "read_only"))])

@router.get("/{id}/packages/upgrades", response_model=PackageUpgradeCheckResponse)
def check_server_package_upgrades(id: int, db: Session = Depends(get_db)):
    """Scans for available system packages and pending security updates."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        # Check if apt exists
        cmd = "apt list --upgradable 2>/dev/null"
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=15)
        lines = stdout.read().decode("utf-8", errors="replace").splitlines()

        packages: List[PackageItem] = []
        security_count = 0

        for line in lines:
            line = line.strip()
            if not line or "Listing..." in line or "/" not in line:
                continue

            try:
                # e.g.: curl/jammy-updates,jammy-security 7.81.0-1ubuntu1.16 amd64 [upgradable from: 7.81.0-1ubuntu1.15]
                pkg_part, rest = line.split("/", 1)
                is_sec = "security" in rest.lower()
                if is_sec:
                    security_count += 1

                tokens = rest.split()
                candidate_ver = tokens[1] if len(tokens) > 1 else "latest"
                current_ver = "unknown"
                if "from:" in line:
                    current_ver = line.split("from:")[1].replace("]", "").strip()

                packages.append(PackageItem(
                    package_name=pkg_part.strip(),
                    current_version=current_ver,
                    candidate_version=candidate_ver,
                    is_security=is_sec
                ))
            except Exception:
                continue

        return PackageUpgradeCheckResponse(
            total_upgrades=len(packages),
            security_upgrades=security_count,
            packages=packages
        )

    except Exception as e:
        logger.error(f"Failed to check packages: {e}")
        return PackageUpgradeCheckResponse(total_upgrades=0, security_upgrades=0, packages=[])
    finally:
        ssh.close()

@router.post("/{id}/packages/upgrade", response_model=PackageUpgradeRunResponse)
def run_server_package_upgrade(id: int, db: Session = Depends(get_db)):
    """Runs a non-interactive system package upgrade on the target server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    start_time = time.perf_counter()
    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        cmd = "sudo -n DEBIAN_FRONTEND=noninteractive apt-get update && sudo -n DEBIAN_FRONTEND=noninteractive apt-get -y upgrade 2>&1"
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=180)
        out = stdout.read().decode("utf-8", errors="replace")
        exit_code = stdout.channel.recv_exit_status()
        duration_ms = int((time.perf_counter() - start_time) * 1000)

        return PackageUpgradeRunResponse(
            success=(exit_code == 0),
            output=out or "Package upgrade process completed.",
            duration_ms=duration_ms
        )
    except Exception as e:
        logger.error(f"Upgrade error: {e}")
        return PackageUpgradeRunResponse(
            success=False,
            output=str(e),
            duration_ms=int((time.perf_counter() - start_time) * 1000)
        )
    finally:
        ssh.close()
