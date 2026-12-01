from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from datetime import datetime, timezone
from app.database import get_db
from app.models.server import Server
from app.models.docker_host import DockerHost
from app.config import settings

router = APIRouter(tags=["Health"])

@router.get("/health")
def get_health(db: Session = Depends(get_db)):
    server_count = db.query(Server).count()
    online_count = db.query(Server).filter(Server.status == "online").count()
    docker_host_count = db.query(DockerHost).count()

    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": "1.0.0-mvp",
        "demo_mode": settings.DEMO_MODE,
        "servers_total": server_count,
        "servers_online": online_count,
        "docker_hosts": docker_host_count,
        "timestamp": datetime.now(timezone.utc)
    }
