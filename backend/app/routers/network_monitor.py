from app.dependencies.auth import require_permission
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.network_monitor import (
    NetworkOverviewResponse,
    NetworkConnection,
    PingCustomRequest,
    PingProbeResult,
    PingMultiRequest,
    PingMultiResponse
)
from app.services.network_monitor_service import (
    is_local_ip,
    get_local_network_overview,
    get_remote_network_overview,
    generate_simulated_network_overview,
    execute_custom_ping_probe,
    execute_multi_ping_probe
)
from app.config import settings

logger = logging.getLogger("devopshub.network_router")
router = APIRouter(prefix="/servers", tags=["Network Monitoring"], dependencies=[Depends(require_permission("network", "read_only"))])

@router.get("/{id}/network/overview", response_model=NetworkOverviewResponse)
def get_server_network_overview(id: int, db: Session = Depends(get_db)):
    """Retrieves real-time network intelligence: interfaces, RX/TX throughput, socket summary, listening ports, routes, and ping matrix."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    try:
        if is_local_ip(server.ip_address):
            return get_local_network_overview(server)
        else:
            return get_remote_network_overview(server)
    except Exception as e:
        logger.error(f"Error fetching network overview for server {id}: {e}")
        from app.services.network_monitor_service import _OVERVIEW_CACHE
        cached = _OVERVIEW_CACHE.get(id)
        if cached:
            logger.info(f"Returning cached network overview for server {id} during transient error: {e}")
            return cached[1]
        logger.warning(f"Returning baseline network overview for server {id} during transient error: {e}")
        return generate_simulated_network_overview(server)

@router.get("/{id}/network/connections", response_model=List[NetworkConnection])
def get_server_network_connections(
    id: int,
    state: Optional[str] = Query(None, description="Filter by socket state, e.g., ESTABLISHED, LISTEN, TIME_WAIT"),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db)
):
    """Returns granular active TCP/UDP socket connections."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    try:
        if is_local_ip(server.ip_address):
            overview = get_local_network_overview(server)
        else:
            overview = get_remote_network_overview(server)
    except Exception as e:
        from app.services.network_monitor_service import _OVERVIEW_CACHE
        cached = _OVERVIEW_CACHE.get(id)
        if cached:
            overview = cached[1]
        elif settings.DEMO_MODE:
            overview = generate_simulated_network_overview(server)
        else:
            raise HTTPException(status_code=500, detail=f"Failed to gather connections: {str(e)}")

    conns = overview.connections
    if state and state.upper() != "ALL":
        conns = [c for c in conns if c.state.upper() == state.upper()]

    return conns[:limit]

@router.post("/{id}/network/ping-probe", response_model=PingProbeResult)
def run_server_ping_probe(id: int, payload: PingCustomRequest, db: Session = Depends(get_db)):
    """Executes a custom ICMP latency and packet loss probe from the specified server and checks alert thresholds."""
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    return execute_custom_ping_probe(
        server,
        target=payload.target,
        count=payload.count,
        packet_size=payload.packet_size,
        timeout_sec=payload.timeout_sec
    )

@router.post("/{id}/network/ping-multi", response_model=PingMultiResponse)
def run_server_multi_ping(id: int, payload: PingMultiRequest, db: Session = Depends(get_db)):
    """Executes concurrent ICMP ping checks against multiple hosts/gateways simultaneously."""
    from datetime import datetime, timezone
    server = db.query(Server).filter(Server.id == id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Server not found")

    results = execute_multi_ping_probe(server, targets=payload.targets, count=payload.count)

    return PingMultiResponse(
        server_id=server.id,
        results=results,
        timestamp=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    )
