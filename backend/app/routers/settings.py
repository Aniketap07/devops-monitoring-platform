from fastapi import APIRouter, Depends
from app.config import settings
from app.dependencies.auth import require_permission
from app.models.user import User
import platform

router = APIRouter(prefix="/settings", tags=["Settings"])

@router.get("")
def get_settings(
    current_user: User = Depends(require_permission("settings", "read_only"))
):
    return {
        "project_name": settings.PROJECT_NAME,
        "demo_mode": settings.DEMO_MODE,
        "encryption_enabled": bool(settings.ENCRYPTION_KEY),
        "ssh_timeout_seconds": settings.SSH_DEFAULT_TIMEOUT,
        "docker_timeout_seconds": settings.DOCKER_DEFAULT_TIMEOUT,
        "host_os": f"{platform.system()} {platform.release()}",
        "architecture": platform.machine()
    }

@router.post("/toggle-demo")
def toggle_demo_mode(
    current_user: User = Depends(require_permission("settings", "read_write"))
):
    settings.DEMO_MODE = not settings.DEMO_MODE
    return {
        "demo_mode": settings.DEMO_MODE,
        "message": f"Demo Mode has been {'enabled' if settings.DEMO_MODE else 'disabled'}."
    }
