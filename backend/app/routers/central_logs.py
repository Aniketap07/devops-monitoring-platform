import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.central_logs import (
    CentralLogSearchRequest,
    CentralLogSearchResponse
)
from app.services.central_log_service import collect_central_logs
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.central_logs_router")
router = APIRouter(
    prefix="/logs",
    tags=["Centralized Fleet Log Search"],
    dependencies=[Depends(require_permission("servers", "read_only"))]
)

@router.post("/search", response_model=CentralLogSearchResponse)
def search_fleet_logs(payload: CentralLogSearchRequest, db: Session = Depends(get_db)):
    """Aggregates and queries logs across all Linux servers (journalctl, syslog, Nginx) and Docker containers."""
    try:
        return collect_central_logs(db, payload)
    except Exception as e:
        logger.error(f"Error during centralized log search: {e}")
        raise HTTPException(status_code=500, detail=f"Centralized log search failed: {str(e)}")
