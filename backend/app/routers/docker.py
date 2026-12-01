from fastapi import APIRouter, Depends, HTTPException, Request, Query, status
from sqlalchemy.orm import Session
from typing import List, Optional
from datetime import datetime, timezone

from app.database import get_db
from app.models.docker_host import DockerHost
from app.models.server import Server
from app.schemas.docker import (
    DockerHostCreate, DockerHostResponse, ContainerInfo,
    ContainerLogsResponse, QuickDockerHostCreate
)
from app.schemas.features import DeployContainerRequest, DockerComposeStack
from app.services.docker_service import DockerService
from app.services.crypto import encrypt_secret
from app.services.audit_service import log_action
from app.dependencies.auth import require_permission
from app.models.user import User

router = APIRouter(prefix="/docker", tags=["Docker"])

@router.get("/hosts", response_model=List[DockerHostResponse])
def list_docker_hosts(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("docker", "read_only"))
):
    """List registered Docker hosts and auto-sync online servers as Docker hosts."""
    default_host = db.query(DockerHost).filter(DockerHost.is_local == True).first()
    if not default_host:
        default_host = DockerHost(
            name="Primary Docker Engine",
            host_url="local",
            is_local=True,
            status="active"
        )
        db.add(default_host)
        db.commit()

    servers = db.query(Server).all()
    for s in servers:
        if s.ip_address in ("127.0.0.1", "localhost"):
            continue
        existing = db.query(DockerHost).filter(DockerHost.server_id == s.id).first()
        if not existing:
            new_host = DockerHost(
                name=f"{s.name} ({s.ip_address})",
                host_url=f"ssh://{s.ip_address}:{s.ssh_port}",
                server_id=s.id,
                is_local=False,
                status="active"
            )
            db.add(new_host)
            db.commit()
        else:
            existing.name = f"{s.name} ({s.ip_address})"
            db.commit()

    hosts = db.query(DockerHost).order_by(DockerHost.id.asc()).all()
    return hosts

@router.post("/hosts", response_model=DockerHostResponse, status_code=status.HTTP_201_CREATED)
def create_docker_host(host_in: DockerHostCreate, request: Request, db: Session = Depends(get_db)):
    """Registers a new Docker host endpoint."""
    host = DockerHost(
        name=host_in.name,
        host_url=host_in.host_url,
        server_id=host_in.server_id,
        is_local=host_in.is_local,
        status="active"
    )
    db.add(host)
    db.commit()
    db.refresh(host)

    log_action(
        db,
        action="DOCKER_HOST_CREATE",
        resource_type="docker",
        resource_id=str(host.id),
        details=f"Added Docker host '{host.name}' ({host.host_url})",
        client_ip=request.client.host if request.client else None
    )

    return host

@router.post("/quick-connect", response_model=DockerHostResponse, status_code=status.HTTP_201_CREATED)
def quick_connect_docker_host(payload: QuickDockerHostCreate, request: Request, db: Session = Depends(get_db)):
    """Quickly connects a server via SSH (username, IP, key) and registers it as a Docker host."""
    # Find or create server
    server = db.query(Server).filter(
        Server.ip_address == payload.ip_address,
        Server.ssh_port == payload.ssh_port
    ).first()

    encrypted = encrypt_secret(payload.credential) if payload.credential else None

    if not server:
        server = Server(
            name=payload.name,
            ip_address=payload.ip_address,
            ssh_port=payload.ssh_port,
            username=payload.username,
            auth_type=payload.auth_type,
            encrypted_credential=encrypted,
            status="online",
            status_message="Connected via Quick Docker Connect"
        )
        db.add(server)
        db.commit()
        db.refresh(server)
    else:
        server.name = payload.name
        server.username = payload.username
        server.auth_type = payload.auth_type
        if encrypted:
            server.encrypted_credential = encrypted
        server.status = "online"
        db.commit()
        db.refresh(server)

    # Link Docker host
    host = db.query(DockerHost).filter(DockerHost.server_id == server.id).first()
    if not host:
        host = DockerHost(
            name=f"{server.name} ({server.ip_address})",
            host_url=f"ssh://{server.ip_address}:{server.ssh_port}",
            server_id=server.id,
            is_local=False,
            status="active"
        )
        db.add(host)
        db.commit()
        db.refresh(host)

    log_action(
        db,
        action="DOCKER_QUICK_CONNECT",
        resource_type="docker",
        resource_id=str(host.id),
        details=f"Quick connected Docker host '{host.name}' ({server.username}@{server.ip_address})",
        client_ip=request.client.host if request.client else None
    )

    return host

@router.get("/containers", response_model=List[ContainerInfo])
def get_all_containers(db: Session = Depends(get_db)):
    """Aggregates and returns ALL containers across all active Docker hosts in one unified list."""
    hosts = list_docker_hosts(db)
    all_containers: List[ContainerInfo] = []

    for host in hosts:
        server = None
        if host.server_id:
            server = db.query(Server).filter(Server.id == host.server_id).first()
            if server and server.status == "offline":
                continue

        try:
            service = DockerService(host_url=host.host_url, server=server)
            containers = service.list_containers(host_id=host.id, host_name=host.name)
            all_containers.extend(containers)
        except Exception:
            pass

    return all_containers

@router.get("/hosts/{id}/containers", response_model=List[ContainerInfo])
def get_host_containers(id: int, db: Session = Depends(get_db)):
    """Lists all containers on the specified Docker host."""
    host = db.query(DockerHost).filter(DockerHost.id == id).first()
    server = None
    if host and host.server_id:
        server = db.query(Server).filter(Server.id == host.server_id).first()

    host_name = host.name if host else "Docker Engine"
    host_url = host.host_url if host else "local"

    service = DockerService(host_url=host_url, server=server)
    return service.list_containers(host_id=id, host_name=host_name)

@router.post("/containers/{id}/start")
def start_container(
    id: str,
    request: Request,
    host_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("docker", "execute"))
):
    """Starts a container by container ID."""
    server = None
    host_url = "local"
    if host_id:
        h = db.query(DockerHost).filter(DockerHost.id == host_id).first()
        if h:
            host_url = h.host_url
            if h.server_id:
                server = db.query(Server).filter(Server.id == h.server_id).first()

    service = DockerService(host_url=host_url, server=server)
    res = service.start_container(id)

    log_action(
        db,
        action="CONTAINER_START",
        resource_type="docker",
        resource_id=id,
        details=res.get("message", "Start container attempt"),
        status="success" if res.get("success") else "failed",
        client_ip=request.client.host if request.client else None
    )

    if not res.get("success"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("message"))
    return res

@router.post("/containers/{id}/stop")
def stop_container(
    id: str,
    request: Request,
    host_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("docker", "execute"))
):
    """Stops a running container by container ID."""
    server = None
    host_url = "local"
    if host_id:
        h = db.query(DockerHost).filter(DockerHost.id == host_id).first()
        if h:
            host_url = h.host_url
            if h.server_id:
                server = db.query(Server).filter(Server.id == h.server_id).first()

    service = DockerService(host_url=host_url, server=server)
    res = service.stop_container(id)

    log_action(
        db,
        action="CONTAINER_STOP",
        resource_type="docker",
        resource_id=id,
        details=res.get("message", "Stop container attempt"),
        status="success" if res.get("success") else "failed",
        client_ip=request.client.host if request.client else None
    )

    if not res.get("success"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("message"))
    return res

@router.post("/containers/{id}/restart")
def restart_container(
    id: str,
    request: Request,
    host_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_permission("docker", "execute"))
):
    """Restarts a container by container ID."""
    server = None
    host_url = "local"
    if host_id:
        h = db.query(DockerHost).filter(DockerHost.id == host_id).first()
        if h:
            host_url = h.host_url
            if h.server_id:
                server = db.query(Server).filter(Server.id == h.server_id).first()

    service = DockerService(host_url=host_url, server=server)
    res = service.restart_container(id)

    log_action(
        db,
        action="CONTAINER_RESTART",
        resource_type="docker",
        resource_id=id,
        details=res.get("message", "Restart container attempt"),
        status="success" if res.get("success") else "failed",
        client_ip=request.client.host if request.client else None
    )

    if not res.get("success"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res.get("message"))
    return res

@router.get("/containers/{id}/logs", response_model=ContainerLogsResponse)
def get_container_logs(
    id: str,
    tail: int = Query(150, ge=1, le=1000),
    host_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    """Retrieves standard output and error logs from container."""
    server = None
    host_url = "local"
    if host_id:
        h = db.query(DockerHost).filter(DockerHost.id == host_id).first()
        if h:
            host_url = h.host_url
            if h.server_id:
                server = db.query(Server).filter(Server.id == h.server_id).first()

    service = DockerService(host_url=host_url, server=server)
    return service.get_container_logs(id, tail=tail)

@router.post("/deploy")
def deploy_new_container(
    payload: DeployContainerRequest,
    request: Request,
    db: Session = Depends(get_db)
):
    """Deploys and starts a new container on the designated host."""
    host = db.query(DockerHost).filter(DockerHost.id == payload.host_id).first()
    if not host:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Docker host not found")

    server = None
    if host.server_id:
        server = db.query(Server).filter(Server.id == host.server_id).first()

    service = DockerService(host_url=host.host_url, server=server)
    try:
        res = service.deploy_container(
            image=payload.image,
            name=payload.name,
            ports=payload.ports,
            env_vars=payload.env_vars,
            volumes=payload.volumes,
            restart_policy=payload.restart_policy or "unless-stopped"
        )
        log_action(
            db,
            action="CONTAINER_DEPLOY",
            resource_type="docker",
            resource_id=res.get("id", "new"),
            details=f"Deployed {payload.image} on {host.name}",
            status="success",
            client_ip=request.client.host if request.client else None
        )
        return res
    except Exception as e:
        log_action(
            db,
            action="CONTAINER_DEPLOY",
            resource_type="docker",
            resource_id="unknown",
            details=f"Failed deploy {payload.image} on {host.name}: {str(e)}",
            status="failed",
            client_ip=request.client.host if request.client else None
        )
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))

@router.get("/stacks", response_model=List[DockerComposeStack])
def get_compose_stacks(db: Session = Depends(get_db)):
    """Retrieves all detected Docker Compose stacks across all active hosts."""
    hosts = db.query(DockerHost).filter(DockerHost.status == "active").all()
    all_stacks = []
    for host in hosts:
        server = None
        if host.server_id:
            server = db.query(Server).filter(Server.id == host.server_id).first()
            if server and server.status == "offline":
                continue
        try:
            service = DockerService(host_url=host.host_url, server=server)
            stacks = service.list_compose_stacks(host.id, host.name)
            for s in stacks:
                all_stacks.append(DockerComposeStack(**s))
        except Exception:
            pass
    return all_stacks
