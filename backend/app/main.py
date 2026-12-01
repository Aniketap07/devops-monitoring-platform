import logging
import asyncio
import os
import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import engine, Base, SessionLocal
from app.models.server import Server
from app.models.docker_host import DockerHost
from app.models.user import User
from app.models.audit_log import AuditLog
from app.services.crypto import encrypt_secret

from app.routers import (
    health, servers, docker, audit, settings as settings_router,
    terminal, services, server_logs, batch_exec, alerts,
    sftp, firewall, cron, ssl_tracker, ci_deploy, backups,
    site_monitors, app_store, processes, packages, network_diag, db_inspector,
    network_monitor, devops_studio, ansible, central_logs, kubernetes,
    agent, dashboard, cicd, auth, users, permissions, watchdog
)
from app.services.site_monitor_service import check_all_active_sites
from app.services.monitoring_worker import central_monitoring_background_worker
from app.services.watchdog_service import run_watchdog_cycle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("devopshub")

def init_db():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # Seed default docker host if none exists
        if db.query(DockerHost).count() == 0:
            default_host = DockerHost(
                name="Primary Docker Engine",
                host_url="local",
                is_local=True,
                status="active"
            )
            db.add(default_host)
            db.commit()

        # Seed default administrator account if no users exist
        if db.query(User).count() == 0:
            from app.services.auth_service import hash_password
            admin_user = User(
                username=settings.INITIAL_ADMIN_USERNAME,
                email=settings.INITIAL_ADMIN_EMAIL,
                full_name="System Administrator",
                hashed_password=hash_password(settings.INITIAL_ADMIN_PASSWORD),
                role="admin",
                is_active=True,
                is_admin=True,
            )
            db.add(admin_user)
            db.commit()
            logger.info(f"Default administrator account created: {settings.INITIAL_ADMIN_USERNAME}")

        # Seed Watchdog Settings and default demo rule/incident if empty
        from app.models.watchdog import WatchdogSettings, AutoRecoveryRule, AutoRecoveryIncident
        from datetime import datetime, timedelta
        if db.query(WatchdogSettings).count() == 0:
            ws = WatchdogSettings(
                is_enabled=True,
                check_interval_seconds=30,
                notify_on_recovery=True,
                notify_on_failure=True
            )
            db.add(ws)
            db.commit()

        if db.query(AutoRecoveryRule).count() == 0:
            sample_rule = AutoRecoveryRule(
                name="Billing API Container Auto-Recovery",
                target_type="docker",
                target_name="billing-api",
                failure_threshold=3,
                cooldown_seconds=300,
                max_restart_attempts=3,
                action_type="restart",
                is_enabled=True,
                consecutive_failures=0,
                last_status="healthy",
                last_checked_at=datetime.utcnow()
            )
            db.add(sample_rule)
            db.commit()
            db.refresh(sample_rule)

            sample_incident = AutoRecoveryIncident(
                rule_id=sample_rule.id,
                rule_name=sample_rule.name,
                target_type=sample_rule.target_type,
                target_name=sample_rule.target_name,
                trigger_reason="Failed 3 consecutive health checks: Connection refused (port 8080)",
                action_taken="Restarted Docker container 'billing-api'",
                status="restarted_healthy",
                recovery_duration_seconds=12,
                summary_message="Service billing-api failed at 03:14 AM — restarted automatically, healthy after 12s.",
                log_details="docker restart billing-api executed successfully.\nHealth check verified HTTP 200 OK after 12 seconds.",
                created_at=datetime.utcnow() - timedelta(minutes=45),
                resolved_at=datetime.utcnow() - timedelta(minutes=45) + timedelta(seconds=12)
            )
            db.add(sample_incident)
            db.commit()
    finally:
        db.close()

# Initialize tables immediately upon module loading
init_db()

def run_site_monitor_cycle():
    db = SessionLocal()
    try:
        check_all_active_sites(db)
    finally:
        db.close()

async def site_monitor_background_worker():
    """Background worker that continuously executes due health checks for active site monitors in background threads."""
    logger.info("Site Monitor background worker started.")
    await asyncio.sleep(5)
    while True:
        try:
            await asyncio.to_thread(run_site_monitor_cycle)
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Error in site monitor background check: {e}")
        await asyncio.sleep(15)

async def watchdog_background_worker():
    """Background worker that continuously evaluates auto-recovery rules every 25s."""
    logger.info("DevOpsHub Self-Healing Watchdog background worker started.")
    await asyncio.sleep(5)
    while True:
        try:
            await asyncio.to_thread(run_watchdog_cycle)
        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Error in watchdog background worker: {e}")
        await asyncio.sleep(25)

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("DevOpsHub Backend successfully started.")
    site_worker_task = asyncio.create_task(site_monitor_background_worker())
    mon_worker_task = asyncio.create_task(central_monitoring_background_worker())
    watchdog_worker_task = asyncio.create_task(watchdog_background_worker())
    yield
    site_worker_task.cancel()
    mon_worker_task.cancel()
    watchdog_worker_task.cancel()
    logger.info("DevOpsHub Backend shutdown.")

app = FastAPI(
    title=settings.PROJECT_NAME,
    description="DevOpsHub: Self-Hosted DevOps Dashboard for Linux Server & Resource Monitoring",
    version="1.0.0-mvp",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Audit/Latency middleware
@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = f"{process_time:.4f}s"
    return response

# Register Routers
app.include_router(auth.router, prefix=settings.API_V1_PREFIX)
app.include_router(users.router, prefix=settings.API_V1_PREFIX)
app.include_router(permissions.router, prefix=settings.API_V1_PREFIX)
app.include_router(health.router, prefix=settings.API_V1_PREFIX)
app.include_router(servers.router, prefix=settings.API_V1_PREFIX)
app.include_router(services.router, prefix=settings.API_V1_PREFIX)
app.include_router(server_logs.router, prefix=settings.API_V1_PREFIX)
app.include_router(batch_exec.router, prefix=settings.API_V1_PREFIX)
app.include_router(docker.router, prefix=settings.API_V1_PREFIX)
app.include_router(alerts.router, prefix=settings.API_V1_PREFIX)
app.include_router(audit.router, prefix=settings.API_V1_PREFIX)
app.include_router(settings_router.router, prefix=settings.API_V1_PREFIX)
app.include_router(terminal.router, prefix=settings.API_V1_PREFIX)
app.include_router(sftp.router, prefix=settings.API_V1_PREFIX)
app.include_router(firewall.router, prefix=settings.API_V1_PREFIX)
app.include_router(cron.router, prefix=settings.API_V1_PREFIX)
app.include_router(ssl_tracker.router, prefix=settings.API_V1_PREFIX)
app.include_router(ci_deploy.router, prefix=settings.API_V1_PREFIX)
app.include_router(backups.router, prefix=settings.API_V1_PREFIX)
app.include_router(site_monitors.router, prefix=settings.API_V1_PREFIX)
app.include_router(app_store.router, prefix=settings.API_V1_PREFIX)
app.include_router(processes.router, prefix=settings.API_V1_PREFIX)
app.include_router(packages.router, prefix=settings.API_V1_PREFIX)
app.include_router(network_diag.router, prefix=settings.API_V1_PREFIX)
app.include_router(db_inspector.router, prefix=settings.API_V1_PREFIX)
app.include_router(network_monitor.router, prefix=settings.API_V1_PREFIX)
app.include_router(devops_studio.router, prefix=settings.API_V1_PREFIX)
app.include_router(ansible.router, prefix=settings.API_V1_PREFIX)
app.include_router(central_logs.router, prefix=settings.API_V1_PREFIX)
app.include_router(kubernetes.router, prefix=settings.API_V1_PREFIX)
app.include_router(agent.router, prefix=settings.API_V1_PREFIX)
app.include_router(dashboard.router, prefix=settings.API_V1_PREFIX)
app.include_router(cicd.router, prefix=settings.API_V1_PREFIX)
app.include_router(watchdog.router, prefix=settings.API_V1_PREFIX)

# Serve production frontend SPA if dist exists
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "dist"))
if os.path.exists(os.path.join(frontend_dist, "index.html")):
    from fastapi.staticfiles import StaticFiles
    from fastapi.responses import FileResponse

    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "docs" or full_path == "openapi.json":
            raise HTTPException(status_code=404, detail="Not Found")
        file_path = os.path.join(frontend_dist, full_path)
        if os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(frontend_dist, "index.html"))
else:
    @app.get("/")
    def root():
        return {
            "service": "DevOpsHub API",
            "documentation": "/docs",
            "health": f"{settings.API_V1_PREFIX}/health"
        }
