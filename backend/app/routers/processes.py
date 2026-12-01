from app.dependencies.auth import require_permission
import logging
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.server_extended import (
    ProcessItem,
    ProcessKillRequest,
    ProcessKillResponse
)
from app.services.ssh_client import get_ssh_client

logger = logging.getLogger("devopshub.processes")
router = APIRouter(prefix="/servers", tags=["Process Explorer"], dependencies=[Depends(require_permission("processes", "read_only"))])

@router.get("/{id}/processes", response_model=List[ProcessItem])
def list_server_processes(id: int, db: Session = Depends(get_db)):
    """Fetches top active processes on the remote server sorted by CPU usage."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        # Command outputs: PID USER %CPU %MEM VSZ RSS STAT START TIME COMMAND [ARGS...]
        cmd = "ps -eo pid,user,%cpu,%mem,vsz,rss,stat,start,time,comm,args --sort=-%cpu | head -n 70"
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=10)
        lines = stdout.read().decode("utf-8", errors="replace").splitlines()

        processes: List[ProcessItem] = []
        if len(lines) > 1:
            for line in lines[1:]:
                parts = line.split(None, 10)
                if len(parts) >= 11:
                    try:
                        pid = int(parts[0])
                        user = parts[1]
                        cpu = float(parts[2])
                        mem = float(parts[3])
                        vsz_mb = round(float(parts[4]) / 1024, 1)
                        rss_mb = round(float(parts[5]) / 1024, 1)
                        stat = parts[6]
                        start_time = parts[7]
                        # comm = parts[9]
                        cmd_args = parts[10]

                        processes.append(ProcessItem(
                            pid=pid,
                            user=user,
                            cpu_percent=cpu,
                            mem_percent=mem,
                            vsz_mb=vsz_mb,
                            rss_mb=rss_mb,
                            stat=stat,
                            start_time=start_time,
                            command=cmd_args
                        ))
                    except (ValueError, IndexError):
                        continue

        return processes
    except Exception as e:
        logger.error(f"Failed to list processes: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to query server processes: {e}")
    finally:
        ssh.close()

@router.post("/{id}/processes/{pid}/kill", response_model=ProcessKillResponse)
def kill_server_process(id: int, pid: int, payload: ProcessKillRequest, db: Session = Depends(get_db)):
    """Sends a kill signal (15=SIGTERM or 9=SIGKILL) to a process on the remote server."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    sig = payload.signal if payload.signal in (9, 15) else 15
    sig_name = "SIGKILL" if sig == 9 else "SIGTERM"

    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    try:
        cmd = f"kill -{sig} {pid} 2>&1 || sudo -n kill -{sig} {pid} 2>&1"
        stdin, stdout, stderr = ssh.exec_command(cmd, timeout=8)
        out = stdout.read().decode("utf-8", errors="replace").strip()
        exit_code = stdout.channel.recv_exit_status()

        if exit_code != 0 and out:
            return ProcessKillResponse(
                success=False,
                message=f"Failed to send {sig_name} to PID {pid}: {out}"
            )

        return ProcessKillResponse(
            success=True,
            message=f"Signal {sig_name} successfully dispatched to PID {pid}."
        )
    except Exception as e:
        logger.error(f"Failed to kill process: {e}")
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        ssh.close()
