import time
import logging
from typing import List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.server import Server
from app.schemas.app_store import (
    AppTemplate,
    EnvVarDefinition,
    AppDeployRequest,
    AppDeployResponse
)
from app.services.ssh_client import get_ssh_client
from app.dependencies.auth import require_permission

logger = logging.getLogger("devopshub.app_store")
router = APIRouter(
    prefix="/app-store",
    tags=["App Store"],
    dependencies=[Depends(require_permission("settings", "read_only"))]
)

TEMPLATES: List[AppTemplate] = [
    AppTemplate(
        id="postgres-pgadmin",
        name="PostgreSQL & pgAdmin",
        category="database",
        description="High-performance relational SQL database with official pgAdmin 4 web management interface.",
        icon="Database",
        version="16-alpine",
        default_port=5432,
        env_vars=[
            EnvVarDefinition(name="POSTGRES_DB", label="Database Name", default_value="app_db"),
            EnvVarDefinition(name="POSTGRES_USER", label="Database Username", default_value="postgres"),
            EnvVarDefinition(name="POSTGRES_PASSWORD", label="Database Password", default_value="postgres_secret_123", is_secret=True),
            EnvVarDefinition(name="PGADMIN_DEFAULT_EMAIL", label="pgAdmin Web Login Email", default_value="admin@example.com"),
            EnvVarDefinition(name="PGADMIN_DEFAULT_PASSWORD", label="pgAdmin Web Password", default_value="admin_secret_123", is_secret=True),
            EnvVarDefinition(name="PGADMIN_PORT", label="pgAdmin HTTP Port", default_value="5050")
        ],
        docker_compose_yaml="""services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: ${POSTGRES_DB}
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
    ports:
      - "${PORT}:5432"
    volumes:
      - pg_data:/var/lib/postgresql/data

  pgadmin:
    image: dpage/pgadmin4:latest
    restart: unless-stopped
    environment:
      PGADMIN_DEFAULT_EMAIL: ${PGADMIN_DEFAULT_EMAIL}
      PGADMIN_DEFAULT_PASSWORD: ${PGADMIN_DEFAULT_PASSWORD}
    ports:
      - "${PGADMIN_PORT}:80"
    depends_on:
      - db

volumes:
  pg_data:
"""
    ),
    AppTemplate(
        id="mysql-phpmyadmin",
        name="MySQL & phpMyAdmin",
        category="database",
        description="Standard enterprise SQL database paired with phpMyAdmin web administration portal.",
        icon="Database",
        version="8.0",
        default_port=3306,
        env_vars=[
            EnvVarDefinition(name="MYSQL_DATABASE", label="Database Name", default_value="app_db"),
            EnvVarDefinition(name="MYSQL_USER", label="User Name", default_value="dbuser"),
            EnvVarDefinition(name="MYSQL_PASSWORD", label="User Password", default_value="db_password_123", is_secret=True),
            EnvVarDefinition(name="MYSQL_ROOT_PASSWORD", label="Root Password", default_value="root_password_123", is_secret=True),
            EnvVarDefinition(name="PMA_PORT", label="phpMyAdmin Web Port", default_value="8080")
        ],
        docker_compose_yaml="""services:
  mysql:
    image: mysql:8.0
    restart: unless-stopped
    environment:
      MYSQL_DATABASE: ${MYSQL_DATABASE}
      MYSQL_USER: ${MYSQL_USER}
      MYSQL_PASSWORD: ${MYSQL_PASSWORD}
      MYSQL_ROOT_PASSWORD: ${MYSQL_ROOT_PASSWORD}
    ports:
      - "${PORT}:3306"
    volumes:
      - mysql_data:/var/lib/mysql

  phpmyadmin:
    image: phpmyadmin:latest
    restart: unless-stopped
    environment:
      PMA_HOST: mysql
      PMA_PORT: 3306
    ports:
      - "${PMA_PORT}:80"
    depends_on:
      - mysql

volumes:
  mysql_data:
"""
    ),
    AppTemplate(
        id="redis-commander",
        name="Redis & Redis Commander",
        category="database",
        description="Ultra-fast in-memory key-value cache and message broker with visual Redis Commander GUI.",
        icon="Zap",
        version="7-alpine",
        default_port=6379,
        env_vars=[
            EnvVarDefinition(name="REDIS_PASSWORD", label="Redis Auth Password (optional)", default_value="redis_secret_123", is_secret=True),
            EnvVarDefinition(name="COMMANDER_PORT", label="Redis Commander Web Port", default_value="8081")
        ],
        docker_compose_yaml="""services:
  redis:
    image: redis:7-alpine
    restart: unless-stopped
    command: redis-server --requirepass ${REDIS_PASSWORD}
    ports:
      - "${PORT}:6379"
    volumes:
      - redis_data:/data

  redis-commander:
    image: rediscommander/redis-commander:latest
    restart: unless-stopped
    environment:
      - REDIS_HOSTS=local:redis:6379:0:${REDIS_PASSWORD}
    ports:
      - "${COMMANDER_PORT}:8081"
    depends_on:
      - redis

volumes:
  redis_data:
"""
    ),
    AppTemplate(
        id="nginx-proxy-manager",
        name="Nginx Proxy Manager",
        category="ingress",
        description="Reverse proxy and SSL certificate manager with an intuitive web dashboard.",
        icon="Shield",
        version="latest",
        default_port=81,
        env_vars=[
            EnvVarDefinition(name="HTTP_PORT", label="Public HTTP Port", default_value="80"),
            EnvVarDefinition(name="HTTPS_PORT", label="Public HTTPS Port", default_value="443")
        ],
        docker_compose_yaml="""services:
  npm:
    image: 'jc21/nginx-proxy-manager:latest'
    restart: unless-stopped
    ports:
      - '${HTTP_PORT}:80'
      - '${PORT}:81'
      - '${HTTPS_PORT}:443'
    volumes:
      - npm_data:/data
      - npm_letsencrypt:/etc/letsencrypt

volumes:
  npm_data:
  npm_letsencrypt:
"""
    ),
    AppTemplate(
        id="uptime-kuma",
        name="Uptime Kuma",
        category="observability",
        description="Self-hosted monitoring tool for HTTP, TCP, Ping, and DNS checks with status pages.",
        icon="Activity",
        version="latest",
        default_port=3001,
        env_vars=[],
        docker_compose_yaml="""services:
  uptime-kuma:
    image: louislam/uptime-kuma:latest
    restart: unless-stopped
    ports:
      - "${PORT}:3001"
    volumes:
      - uptime_data:/app/data

volumes:
  uptime_data:
"""
    ),
    AppTemplate(
        id="minio",
        name="MinIO S3 Object Storage",
        category="storage",
        description="High-performance S3-compatible cloud object storage with web management console.",
        icon="HardDrive",
        version="latest",
        default_port=9000,
        env_vars=[
            EnvVarDefinition(name="MINIO_ROOT_USER", label="MinIO Root User", default_value="minioadmin"),
            EnvVarDefinition(name="MINIO_ROOT_PASSWORD", label="MinIO Root Password", default_value="minioadmin_secret_123", is_secret=True),
            EnvVarDefinition(name="CONSOLE_PORT", label="Web Console Port", default_value="9001")
        ],
        docker_compose_yaml="""services:
  minio:
    image: minio/minio:latest
    restart: unless-stopped
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_ROOT_USER}
      MINIO_ROOT_PASSWORD: ${MINIO_ROOT_PASSWORD}
    ports:
      - "${PORT}:9000"
      - "${CONSOLE_PORT}:9001"
    volumes:
      - minio_data:/data

volumes:
  minio_data:
"""
    ),
    AppTemplate(
        id="rabbitmq",
        name="RabbitMQ & Management",
        category="messaging",
        description="Industry standard message broker supporting AMQP, MQTT, and STOMP with web console.",
        icon="Cpu",
        version="3-management-alpine",
        default_port=5672,
        env_vars=[
            EnvVarDefinition(name="RABBITMQ_DEFAULT_USER", label="Default Username", default_value="admin"),
            EnvVarDefinition(name="RABBITMQ_DEFAULT_PASS", label="Default Password", default_value="rabbit_secret_123", is_secret=True),
            EnvVarDefinition(name="MGMT_PORT", label="Management Web Port", default_value="15672")
        ],
        docker_compose_yaml="""services:
  rabbitmq:
    image: rabbitmq:3-management-alpine
    restart: unless-stopped
    environment:
      RABBITMQ_DEFAULT_USER: ${RABBITMQ_DEFAULT_USER}
      RABBITMQ_DEFAULT_PASS: ${RABBITMQ_DEFAULT_PASS}
    ports:
      - "${PORT}:5672"
      - "${MGMT_PORT}:15672"
    volumes:
      - rabbitmq_data:/var/lib/rabbitmq

volumes:
  rabbitmq_data:
"""
    )
]

@router.get("/templates", response_model=List[AppTemplate])
def get_app_templates():
    """Returns the catalog of 1-click Docker Compose application templates."""
    return TEMPLATES

@router.post("/deploy", response_model=AppDeployResponse)
def deploy_app_template(payload: AppDeployRequest, db: Session = Depends(get_db)):
    """Deploys a pre-configured Docker Compose stack onto the remote server."""
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server:
        raise HTTPException(status_code=404, detail="Target server not found")

    template = next((t for t in TEMPLATES if t.id == payload.template_id), None)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    start_time = time.perf_counter()
    clean_app_name = "".join(c for c in payload.app_name if c.isalnum() or c in ("-", "_")).lower()
    if not clean_app_name:
        clean_app_name = f"app-{int(time.time())}"

    # Render docker-compose.yml replacing placeholders
    rendered_compose = template.docker_compose_yaml
    rendered_compose = rendered_compose.replace("${PORT}", str(payload.port))
    for k, v in payload.env_values.items():
        rendered_compose = rendered_compose.replace(f"${{{k}}}", str(v))

    # Connect via SSH
    try:
        ssh = get_ssh_client(server)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"SSH connection failed: {e}")

    app_dir = f"/opt/devopshub/apps/{clean_app_name}"

    try:
        # Create directory and deploy compose
        script = f"""
mkdir -p {app_dir}
cd {app_dir}
cat << 'EOF' > docker-compose.yml
{rendered_compose}
EOF

# Try modern docker compose then legacy docker-compose
if docker compose version >/dev/null 2>&1; then
    docker compose up -d
elif docker-compose version >/dev/null 2>&1; then
    docker-compose up -d
else
    sudo docker compose up -d || sudo docker-compose up -d
fi
"""
        stdin, stdout, stderr = ssh.exec_command(script, timeout=90)
        out = stdout.read().decode("utf-8", errors="replace")
        err = stderr.read().decode("utf-8", errors="replace")
        exit_code = stdout.channel.recv_exit_status()
        duration_ms = int((time.perf_counter() - start_time) * 1000)

        combined_output = f"{out}\n{err}".strip()

        if exit_code != 0 and "done" not in combined_output.lower() and "started" not in combined_output.lower():
            return AppDeployResponse(
                success=False,
                app_name=clean_app_name,
                port=payload.port,
                output=combined_output or "Deployment command exited with non-zero code.",
                duration_ms=duration_ms
            )

        return AppDeployResponse(
            success=True,
            app_name=clean_app_name,
            port=payload.port,
            output=combined_output or "Containers successfully started in detached mode.",
            duration_ms=duration_ms
        )

    except Exception as e:
        logger.error(f"Deploy error: {e}")
        return AppDeployResponse(
            success=False,
            app_name=clean_app_name,
            port=payload.port,
            output=str(e),
            duration_ms=int((time.perf_counter() - start_time) * 1000)
        )
    finally:
        ssh.close()
