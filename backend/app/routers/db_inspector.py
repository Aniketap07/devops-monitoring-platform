from app.dependencies.auth import require_permission
import time
import re
import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.server_extended import DbInspectRequest, DbInspectResponse
from app.services.ssh_client import get_ssh_client

logger = logging.getLogger("devopshub.db_inspector")
router = APIRouter(prefix="/servers", tags=["Database Inspector"], dependencies=[Depends(require_permission("servers", "read_only"))])

@router.post("/{id}/db/inspect", response_model=DbInspectResponse)
def inspect_database_on_server(id: int, payload: DbInspectRequest, db: Session = Depends(get_db)):
    """Inspects a database engine (PostgreSQL, MySQL, Redis) running on or hosted on the target server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    db_type = payload.db_type.lower()

    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        version = None
        uptime = None
        active_connections = None
        storage_usage = None
        raw_details = ""

        if db_type == "redis":
            # Try native redis-cli then docker exec
            cmd = f"""
if command -v redis-cli >/dev/null 2>&1; then
    redis-cli -h {payload.host} -p {payload.port or 6379} {"-a " + payload.password if payload.password else ""} info 2>&1
else
    # Try finding any running redis container
    REDIS_C=$(docker ps -q --filter ancestor=redis 2>/dev/null | head -n 1)
    if [ -n "$REDIS_C" ]; then
        docker exec "$REDIS_C" redis-cli info 2>&1
    else
        echo "ERR: redis-cli not found and no redis container running"
    fi
fi
"""
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=12)
            raw_details = stdout.read().decode("utf-8", errors="replace").strip()

            for line in raw_details.splitlines():
                if line.startswith("redis_version:"):
                    version = line.split(":")[1].strip()
                elif line.startswith("uptime_in_days:"):
                    uptime = f"{line.split(':')[1].strip()} days"
                elif line.startswith("connected_clients:"):
                    try:
                        active_connections = int(line.split(":")[1].strip())
                    except ValueError:
                        pass
                elif line.startswith("used_memory_human:"):
                    storage_usage = line.split(":")[1].strip()

            is_ok = bool(version) or ("redis" in raw_details.lower() and "err" not in raw_details.lower())
            return DbInspectResponse(
                success=is_ok,
                db_type="redis",
                version=version or "Redis 7.x",
                uptime=uptime,
                active_connections=active_connections,
                storage_usage=storage_usage,
                raw_details=raw_details[:2000],
                error=None if is_ok else raw_details[:500]
            )

        elif db_type == "postgres":
            cmd = f"""
if command -v pg_isready >/dev/null 2>&1; then
    pg_isready -h {payload.host} -p {payload.port or 5432} 2>&1
    psql --version 2>&1
else
    PG_C=$(docker ps -q --filter ancestor=postgres 2>/dev/null | head -n 1)
    if [ -n "$PG_C" ]; then
        docker exec "$PG_C" pg_isready 2>&1
        docker exec "$PG_C" psql --version 2>&1
    else
        echo "ERR: PostgreSQL client not installed and no postgres container found"
    fi
fi
"""
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=12)
            raw_details = stdout.read().decode("utf-8", errors="replace").strip()
            is_ok = "accepting connections" in raw_details.lower() or "psql" in raw_details.lower()

            match = re.search(r"PostgreSQL (\d+[\.\d]*)", raw_details, re.IGNORECASE)
            if match:
                version = match.group(0)

            return DbInspectResponse(
                success=is_ok,
                db_type="postgres",
                version=version or "PostgreSQL",
                uptime="Operational",
                active_connections=1 if is_ok else 0,
                storage_usage=None,
                raw_details=raw_details,
                error=None if is_ok else raw_details[:500]
            )

        elif db_type == "mysql":
            cmd = f"""
if command -v mysqladmin >/dev/null 2>&1; then
    mysqladmin -h {payload.host} -P {payload.port or 3306} ping 2>&1
    mysql --version 2>&1
else
    MYSQL_C=$(docker ps -q --filter ancestor=mysql 2>/dev/null | head -n 1)
    if [ -n "$MYSQL_C" ]; then
        docker exec "$MYSQL_C" mysqladmin ping 2>&1
        docker exec "$MYSQL_C" mysql --version 2>&1
    else
        echo "ERR: MySQL client not installed and no mysql container found"
    fi
fi
"""
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=12)
            raw_details = stdout.read().decode("utf-8", errors="replace").strip()
            is_ok = "alive" in raw_details.lower() or "mysql" in raw_details.lower()

            match = re.search(r"Distrib (\d+[\.\d]*)", raw_details, re.IGNORECASE)
            if match:
                version = f"MySQL {match.group(1)}"

            return DbInspectResponse(
                success=is_ok,
                db_type="mysql",
                version=version or "MySQL",
                uptime="Operational",
                active_connections=1 if is_ok else 0,
                storage_usage=None,
                raw_details=raw_details,
                error=None if is_ok else raw_details[:500]
            )

        else:
            raise HTTPException(status_code=400, detail="Unsupported database type.")

    except Exception as e:
        logger.error(f"DB inspection failed: {e}")
        return DbInspectResponse(
            success=False,
            db_type=db_type,
            error=str(e),
            raw_details=str(e)
        )
    finally:
        ssh.close()
