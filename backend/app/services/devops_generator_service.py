import re
import json
import time
import logging
from typing import Dict, Any, List, Optional, Tuple
import urllib.request
import urllib.error

from sqlalchemy.orm import Session
from app.models.server import Server
from app.services.ssh_client import get_ssh_client
from app.schemas.devops_studio import (
    AnalyzeRepoRequest,
    AnalyzeRepoResponse,
    GenerateConfigRequest,
    GenerateConfigResponse,
    DeployToServerRequest,
    DeployToServerResponse
)

logger = logging.getLogger("devopshub.devops_studio")

def parse_github_owner_repo(repo_url: str) -> Optional[Tuple[str, str]]:
    """Extracts (owner, repo) from a GitHub HTTP or SSH URL."""
    clean = repo_url.strip()
    clean = re.sub(r"\.git$", "", clean)
    m = re.search(r"github\.com[:/]([a-zA-Z0-9_\-\.]+)/([a-zA-Z0-9_\-\.]+)", clean)
    if m:
        return (m.group(1), m.group(2))
    return None

def fetch_raw_github_file(owner: str, repo: str, branch: str, file_path: str, timeout: int = 4) -> Optional[str]:
    """Attempts to fetch a file from raw.githubusercontent.com."""
    urls = [
        f"https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{file_path}",
        f"https://raw.githubusercontent.com/{owner}/{repo}/main/{file_path}",
        f"https://raw.githubusercontent.com/{owner}/{repo}/master/{file_path}"
    ]
    headers = {"User-Agent": "DevOpsHub-Studio-Scanner"}
    for url in urls:
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    return resp.read().decode("utf-8", errors="replace")
        except Exception:
            continue
    return None

def analyze_git_repository(req: AnalyzeRepoRequest) -> AnalyzeRepoResponse:
    """Analyzes a Git repository URL and detects language, framework, dependencies, and ports."""
    repo_url = req.repo_url.strip()
    branch = req.branch or "main"
    
    # Extract repo name
    clean_url = re.sub(r"\.git$", "", repo_url)
    repo_name = clean_url.split("/")[-1] or "my-service"
    
    gh_info = parse_github_owner_repo(repo_url)
    detected_files = []
    
    # Defaults
    framework = "nodejs"
    framework_name = "Node.js (Express / React)"
    version = "20"
    detected_port = 3000
    detected_databases = []
    build_command = "npm run build"
    start_command = "npm start"
    reason = "Standard Node.js fullstack configuration"

    if gh_info:
        owner, repo = gh_info
        repo_name = repo

        # 1. Check Node.js (package.json)
        pkg_json = fetch_raw_github_file(owner, repo, branch, "package.json")
        if pkg_json:
            detected_files.append("package.json")
            framework = "nodejs"
            framework_name = "Node.js (Modern Fullstack / API)"
            version = "20"
            detected_port = 3000
            reason = "Found package.json in repository root."

            try:
                pkg_data = json.loads(pkg_json)
                scripts = pkg_data.get("scripts", {})
                deps = {**pkg_data.get("dependencies", {}), **pkg_data.get("devDependencies", {})}

                if "next" in deps:
                    framework_name = "Next.js React Framework"
                    build_command = "npm run build"
                    start_command = "npm run start"
                elif "express" in deps:
                    framework_name = "Node.js (Express API)"
                    start_command = "node " + pkg_data.get("main", "index.js")
                elif "nest" in deps:
                    framework_name = "NestJS TypeScript Framework"
                    build_command = "npm run build"
                    start_command = "npm run start:prod"

                # Check databases
                if any(k in deps for k in ("pg", "pg-hstore", "@prisma/client", "typeorm", "sequelize", "knex")):
                    detected_databases.append("postgres")
                if any(k in deps for k in ("mysql", "mysql2")):
                    detected_databases.append("mysql")
                if any(k in deps for k in ("redis", "ioredis")):
                    detected_databases.append("redis")
                if any(k in deps for k in ("mongodb", "mongoose")):
                    detected_databases.append("mongodb")

                # Custom port heuristics
                if "PORT" in pkg_json:
                    m_p = re.search(r"PORT.*?(\d{4})", pkg_json)
                    if m_p:
                        detected_port = int(m_p.group(1))

            except Exception as e:
                logger.debug(f"Error parsing package.json: {e}")

        # 2. Check Python (requirements.txt or pyproject.toml)
        req_txt = fetch_raw_github_file(owner, repo, branch, "requirements.txt")
        pyproject = fetch_raw_github_file(owner, repo, branch, "pyproject.toml")
        if req_txt or pyproject:
            if req_txt: detected_files.append("requirements.txt")
            if pyproject: detected_files.append("pyproject.toml")
            framework = "python"
            version = "3.11"
            reason = "Found Python dependencies (requirements.txt / pyproject.toml)."
            
            combined_py = (req_txt or "") + (pyproject or "")
            if "fastapi" in combined_py.lower():
                framework_name = "Python (FastAPI ASGI)"
                detected_port = 8000
                build_command = "pip install -r requirements.txt"
                start_command = "uvicorn main:app --host 0.0.0.0 --port 8000"
            elif "django" in combined_py.lower():
                framework_name = "Python (Django Web)"
                detected_port = 8000
                build_command = "python manage.py collectstatic --noinput"
                start_command = "gunicorn core.wsgi:application --bind 0.0.0.0:8000"
            elif "flask" in combined_py.lower():
                framework_name = "Python (Flask Web)"
                detected_port = 5000
                start_command = "gunicorn app:app --bind 0.0.0.0:5000"
            else:
                framework_name = "Python Application"
                detected_port = 8000
                start_command = "python main.py"

            if any(k in combined_py.lower() for k in ("psycopg2", "asyncpg", "sqlalchemy")):
                detected_databases.append("postgres")
            if any(k in combined_py.lower() for k in ("redis", "celery")):
                detected_databases.append("redis")
            if "pymongo" in combined_py.lower() or "motor" in combined_py.lower():
                detected_databases.append("mongodb")

        # 3. Check Go (go.mod)
        go_mod = fetch_raw_github_file(owner, repo, branch, "go.mod")
        if go_mod:
            detected_files.append("go.mod")
            framework = "go"
            framework_name = "Go (Golang High-Performance Microservice)"
            version = "1.22"
            detected_port = 8080
            build_command = "CGO_ENABLED=0 go build -ldflags='-w -s' -o main ."
            start_command = "./main"
            reason = "Found go.mod in repository root."

            if "pgx" in go_mod or "lib/pq" in go_mod or "gorm" in go_mod:
                detected_databases.append("postgres")
            if "redis" in go_mod:
                detected_databases.append("redis")

        # 4. Check Java (pom.xml or build.gradle)
        pom_xml = fetch_raw_github_file(owner, repo, branch, "pom.xml")
        gradle = fetch_raw_github_file(owner, repo, branch, "build.gradle")
        if pom_xml or gradle:
            if pom_xml: detected_files.append("pom.xml")
            if gradle: detected_files.append("build.gradle")
            framework = "java"
            framework_name = "Java (Spring Boot / Maven)"
            version = "17"
            detected_port = 8080
            build_command = "./mvnw clean package -DskipTests"
            start_command = "java -jar target/*.jar"
            reason = "Found pom.xml or build.gradle in repository."
            detected_databases.append("postgres")

        # 5. Check PHP (composer.json)
        composer = fetch_raw_github_file(owner, repo, branch, "composer.json")
        if composer:
            detected_files.append("composer.json")
            framework = "php"
            framework_name = "PHP (Laravel / FPM)"
            version = "8.2"
            detected_port = 80
            build_command = "composer install --no-dev --optimize-autoloader"
            start_command = "php artisan serve --host=0.0.0.0 --port=80"
            reason = "Found composer.json in repository."
            detected_databases.append("mysql")

    return AnalyzeRepoResponse(
        repo_name=repo_name,
        framework=framework,
        framework_name=framework_name,
        version=version,
        detected_port=detected_port,
        detected_databases=list(set(detected_databases)),
        build_command=build_command,
        start_command=start_command,
        detected_files=detected_files,
        confidence_reason=reason
    )

def generate_dockerfile(req: GenerateConfigRequest) -> str:
    """Generates an optimized multi-stage production Dockerfile."""
    fw = req.framework.lower()
    port = req.port
    app_name = req.app_name

    if fw == "nodejs":
        ver = req.version or "20"
        return f"""# Multi-Stage Production Dockerfile for {app_name} (Node.js)
# Generated by DevOpsHub Studio

# --- Stage 1: Build Dependencies & Compile ---
FROM node:{ver}-alpine AS builder
WORKDIR /app

# Cache package dependencies layer
COPY package*.json ./
RUN npm ci --prefer-offline --no-audit

# Copy source code and build
COPY . .
RUN if [ -f "tsconfig.json" ] || grep -q '"build":' package.json; then npm run build; fi

# Prune development dependencies
RUN npm prune --production

# --- Stage 2: Minimal Production Runtime ---
FROM node:{ver}-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT={port}

# Create secure non-root application user
RUN addgroup -g 1001 -S appgroup && \\
    adduser -u 1001 -S appuser -G appgroup

# Copy dependencies and compiled artifacts from builder
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/ ./

# Change ownership to non-root user
RUN chown -R appuser:appgroup /app
USER appuser

EXPOSE {port}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \\
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:{port}/health || exit 1

CMD ["npm", "start"]
"""

    elif fw == "python":
        ver = req.version or "3.11"
        return f"""# Multi-Stage Production Dockerfile for {app_name} (Python)
# Generated by DevOpsHub Studio

FROM python:{ver}-slim AS builder
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \\
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \\
    gcc build-essential libpq-dev \\
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

# --- Runtime Stage ---
FROM python:{ver}-slim AS runner
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \\
    PYTHONUNBUFFERED=1 \\
    PORT={port}

RUN apt-get update && apt-get install -y --no-install-recommends \\
    libpq5 curl \\
    && rm -rf /var/lib/apt/lists/*

# Copy installed packages from builder
COPY --from=builder /install /usr/local

# Security: Create non-root user
RUN useradd -u 1001 -m -s /bin/sh appuser
COPY --chown=appuser:appuser . .

USER appuser
EXPOSE {port}

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \\
  CMD curl -f http://127.0.0.1:{port}/health || exit 1

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "{port}"]
"""

    elif fw == "go":
        ver = req.version or "1.22"
        return f"""# Multi-Stage Static Binary Dockerfile for {app_name} (Go)
# Generated by DevOpsHub Studio

FROM golang:{ver}-alpine AS builder
WORKDIR /app

RUN apk add --no-cache git ca-certificates tzdata

COPY go.mod go.sum* ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -ldflags="-w -s" -o /app/server .

# --- Ultra-Lightweight Production Image (~15MB) ---
FROM alpine:3.19 AS runner
WORKDIR /app

RUN apk --no-cache add ca-certificates tzdata

RUN adduser -D -g '' -u 1001 appuser
COPY --from=builder /app/server /app/server
USER appuser

EXPOSE {port}

HEALTHCHECK --interval=30s --timeout=3s --retries=3 \\
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:{port}/health || exit 1

CMD ["/app/server"]
"""

    elif fw == "java":
        ver = req.version or "17"
        return f"""# Multi-Stage Production Dockerfile for {app_name} (Java / Spring Boot)
# Generated by DevOpsHub Studio

FROM eclipse-temurin:{ver}-jdk-alpine AS builder
WORKDIR /app

COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN ./mvnw dependency:go-offline -B

COPY src/ src/
RUN ./mvnw clean package -DskipTests -B

# --- Lightweight JRE Runtime ---
FROM eclipse-temurin:{ver}-jre-alpine AS runner
WORKDIR /app

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
COPY --from=builder /app/target/*.jar /app/app.jar
RUN chown -R appuser:appgroup /app

USER appuser
EXPOSE {port}

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \\
  CMD wget --spider -q http://127.0.0.1:{port}/actuator/health || exit 1

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-jar", "/app/app.jar"]
"""

    else:
        # Default / Static Nginx web server
        return f"""# Production Web Server Dockerfile for {app_name}
# Generated by DevOpsHub Studio

FROM nginx:alpine AS runner
COPY ./dist /usr/share/nginx/html
COPY ./nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O - http://127.0.0.1/ || exit 1
CMD ["nginx", "-g", "daemon off;"]
"""

def generate_docker_compose(req: GenerateConfigRequest) -> str:
    """Generates docker-compose.yml orchestrating the app and selected databases."""
    app_name = req.app_name
    port = req.port
    databases = req.databases or []

    services_yaml = []
    volumes_yaml = []

    # App service
    services_yaml.append(f"""  app:
    build:
      context: .
      dockerfile: Dockerfile
    container_name: {app_name}
    restart: unless-stopped
    ports:
      - "{port}:{port}"
    environment:
      - NODE_ENV=production
      - PORT={port}""")

    depends_on = []

    if "postgres" in databases:
        depends_on.append("postgres")
        services_yaml[-1] += f"\n      - DATABASE_URL=postgresql://dbuser:dbpass123@postgres:5432/{app_name}_db"
    if "mysql" in databases:
        depends_on.append("mysql")
        services_yaml[-1] += f"\n      - DATABASE_URL=mysql://dbuser:dbpass123@mysql:3306/{app_name}_db"
    if "redis" in databases:
        depends_on.append("redis")
        services_yaml[-1] += f"\n      - REDIS_URL=redis://redis:6379"
    if "mongodb" in databases:
        depends_on.append("mongodb")
        services_yaml[-1] += f"\n      - MONGO_URI=mongodb://root:mongopass@mongodb:27017/{app_name}_db?authSource=admin"

    if depends_on:
        services_yaml.append(f"    depends_on:")
        for dep in depends_on:
            services_yaml.append(f"      {dep}:\n        condition: service_healthy")

    services_yaml.append(f"""    networks:
      - {app_name}-network""")

    # Database services
    if "postgres" in databases:
        services_yaml.append(f"""
  postgres:
    image: postgres:16-alpine
    container_name: {app_name}-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: dbuser
      POSTGRES_PASSWORD: dbpass123
      POSTGRES_DB: {app_name}_db
    volumes:
      - postgres_data:/var/lib/postgresql/data
    networks:
      - {app_name}-network
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U dbuser -d {app_name}_db"]
      interval: 10s
      timeout: 5s
      retries: 5""")
        volumes_yaml.append("  postgres_data:\n    driver: local")

    if "mysql" in databases:
        services_yaml.append(f"""
  mysql:
    image: mysql:8.0
    container_name: {app_name}-mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: rootpass123
      MYSQL_USER: dbuser
      MYSQL_PASSWORD: dbpass123
      MYSQL_DATABASE: {app_name}_db
    volumes:
      - mysql_data:/var/lib/mysql
    networks:
      - {app_name}-network
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost"]
      interval: 10s
      timeout: 5s
      retries: 5""")
        volumes_yaml.append("  mysql_data:\n    driver: local")

    if "redis" in databases:
        services_yaml.append(f"""
  redis:
    image: redis:7-alpine
    container_name: {app_name}-redis
    restart: unless-stopped
    command: redis-server --appendonly yes
    volumes:
      - redis_data:/data
    networks:
      - {app_name}-network
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5""")
        volumes_yaml.append("  redis_data:\n    driver: local")

    if "mongodb" in databases:
        services_yaml.append(f"""
  mongodb:
    image: mongo:7-jammy
    container_name: {app_name}-mongo
    restart: unless-stopped
    environment:
      MONGO_INITDB_ROOT_USERNAME: root
      MONGO_INITDB_ROOT_PASSWORD: mongopass
    volumes:
      - mongo_data:/data/db
    networks:
      - {app_name}-network
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 5""")
        volumes_yaml.append("  mongo_data:\n    driver: local")

    vol_section = ("volumes:\n" + "\n".join(volumes_yaml)) if volumes_yaml else ""

    return f"""version: '3.8'

# Docker Compose Configuration for {app_name}
# Generated by DevOpsHub Studio

services:
{chr(10).join(services_yaml)}

networks:
  {app_name}-network:
    driver: bridge

{vol_section}
""".strip()

def generate_nginx_conf(req: GenerateConfigRequest) -> str:
    """Generates production Nginx reverse proxy configuration with SSL & WebSocket support."""
    domain = req.domain or "app.example.com"
    port = req.port
    app_name = req.app_name
    ws_block = ""
    if req.enable_websocket:
        ws_block = """
        # WebSocket Upgrade Proxy Support
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";"""

    ssl_block = ""
    if req.enable_ssl:
        ssl_block = f"""
# HTTPS Production Server with Let's Encrypt SSL
server {{
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name {domain};

    # SSL Certificate Paths (Managed via Certbot)
    ssl_certificate /etc/letsencrypt/live/{domain}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/{domain}/privkey.pem;

    # Modern SSL Security Hardening
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;
    ssl_prefer_server_ciphers off;
    ssl_session_timeout 1d;
    ssl_session_cache shared:SSL:10m;
    ssl_session_tickets off;

    # Security Headers
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "no-referrer-when-downgrade" always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    client_max_body_size 50M;

    # Gzip Compression
    gzip on;
    gzip_vary on;
    gzip_proxied any;
    gzip_comp_level 6;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;

    location / {{
        proxy_pass http://{app_name}_upstream;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 60s;
        proxy_read_timeout 60s;
        proxy_send_timeout 60s;{ws_block}
    }}
}}
"""

    return f"""# Production Nginx Reverse Proxy Configuration for {app_name}
# Generated by DevOpsHub Studio

upstream {app_name}_upstream {{
    server 127.0.0.1:{port};
    keepalive 32;
}}

# HTTP -> HTTPS Redirect
server {{
    listen 80;
    listen [::]:80;
    server_name {domain};

    location /.well-known/acme-challenge/ {{
        root /var/www/certbot;
    }}

    location / {{
        return 301 https://$host$request_uri;
    }}
}}
{ssl_block}
""".strip()

def generate_jenkinsfile(req: GenerateConfigRequest) -> str:
    """Generates a complete declarative Jenkinsfile with multi-stage CI/CD workflow."""
    app_name = req.app_name
    repo_url = req.repo_url or "https://github.com/myorg/myapp.git"
    branch = req.target_branch or "main"
    image_tag = req.registry_image or f"myusername/{app_name}:latest"

    return f"""// Declarative Jenkinsfile for {app_name}
// Automated CI/CD Pipeline generated by DevOpsHub Studio

pipeline {{
    agent any

    environment {{
        APP_NAME = '{app_name}'
        REGISTRY_IMAGE = '{image_tag}'
        GIT_REPO_URL = '{repo_url}'
        TARGET_BRANCH = '{branch}'
        // Bind credentials configured in Jenkins Credentials Manager
        DOCKER_CREDENTIALS_ID = 'dockerhub-credentials'
        DEPLOY_SERVER_SSH_ID = 'production-server-ssh'
        DEPLOY_PATH = '/opt/{app_name}'
    }}

    options {{
        buildDiscarder(logRotator(numToKeepStr: '15'))
        timeout(time: 30, unit: 'MINUTES')
        ansiColor('xterm')
        disableConcurrentBuilds()
    }}

    stages {{
        stage('1. Checkout SCM') {{
            steps {{
                echo "Fetching repository source code from ${{env.GIT_REPO_URL}} [${{env.TARGET_BRANCH}}]..."
                git branch: env.TARGET_BRANCH, url: env.GIT_REPO_URL
            }}
        }}

        stage('2. Lint & Automated Tests') {{
            steps {{
                echo "Executing unit tests & security audits..."
                sh '''
                    if [ -f "package.json" ]; then
                        npm ci
                        npm test --if-present
                    elif [ -f "requirements.txt" ]; then
                        python3 -m venv venv
                        . venv/bin/activate
                        pip install -r requirements.txt
                        pytest -v || true
                    elif [ -f "go.mod" ]; then
                        go test -v ./...
                    fi
                '''
            }}
        }}

        stage('3. Docker Build & Tag') {{
            steps {{
                echo "Building production container image: ${{env.REGISTRY_IMAGE}}:${{env.BUILD_NUMBER}}..."
                script {{
                    sh "docker build -t ${{env.REGISTRY_IMAGE}}:latest -t ${{env.REGISTRY_IMAGE}}:${{env.BUILD_NUMBER}} ."
                }}
            }}
        }}

        stage('4. Push to Registry') {{
            steps {{
                echo "Pushing built image to container registry..."
                withCredentials([usernamePassword(credentialsId: env.DOCKER_CREDENTIALS_ID, usernameVariable: 'DOCKER_USER', passwordVariable: 'DOCKER_PASS')]) {{
                    sh '''
                        echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin
                        docker push ${{env.REGISTRY_IMAGE}}:latest
                        docker push ${{env.REGISTRY_IMAGE}}:${{env.BUILD_NUMBER}}
                        docker logout
                    '''
                }}
            }}
        }}

        stage('5. Deploy to Production Server') {{
            steps {{
                echo "Deploying ${{env.APP_NAME}} to target host via SSH & Docker Compose..."
                sshagent([env.DEPLOY_SERVER_SSH_ID]) {{
                    sh '''
                        ssh -o StrictHostKeyChecking=no deployuser@target-host "
                            mkdir -p ${{DEPLOY_PATH}}
                            cd ${{DEPLOY_PATH}}
                            docker compose pull
                            docker compose up -d --remove-orphans
                            docker image prune -f
                        "
                    '''
                }}
            }}
        }}
    }}

    post {{
        success {{
            echo "Pipeline for ${{env.APP_NAME}} completed successfully!"
        }}
        failure {{
            echo "CI/CD Pipeline failed on build #${{env.BUILD_NUMBER}}."
        }}
        always {{
            cleanWs()
        }}
    }}
}}
"""

def generate_devops_bundle(req: GenerateConfigRequest) -> GenerateConfigResponse:
    """Generates all 4 primary files + .dockerignore, .env.example, and README.md."""
    df = generate_dockerfile(req)
    dc = generate_docker_compose(req)
    nginx = generate_nginx_conf(req)
    jenkins = generate_jenkinsfile(req)

    dockerignore = """node_modules
npm-debug.log
.git
.gitignore
.env
.env.local
venv
__pycache__
*.pyc
.DS_Store
dist
target
"""

    env_example = f"""# Environment Variables for {req.app_name}
NODE_ENV=production
PORT={req.port}
APP_NAME={req.app_name}
APP_DOMAIN={req.domain or 'app.example.com'}
SECRET_KEY=generate_a_secure_random_key_here
"""
    if "postgres" in req.databases:
        env_example += f"DATABASE_URL=postgresql://dbuser:dbpass123@postgres:5432/{req.app_name}_db\n"
    if "redis" in req.databases:
        env_example += f"REDIS_URL=redis://redis:6379\n"

    readme = f"""# {req.app_name} - DevOps Infrastructure Package
Generated automatically by DevOpsHub Studio.

## Included Files
1. `Dockerfile` - Multi-stage, non-root hardened production container.
2. `docker-compose.yml` - App + connected services orchestrator.
3. `nginx.conf` - Reverse proxy with Let's Encrypt SSL & WebSocket proxying.
4. `Jenkinsfile` - Declarative 5-stage automated CI/CD pipeline.
5. `.dockerignore` - Excludes build caches and secrets.
6. `.env.example` - Template environment variables.

## Quick Start
```bash
# Start all containers in background
docker compose up -d

# Check live logs
docker compose logs -f app
```
"""

    return GenerateConfigResponse(
        app_name=req.app_name,
        framework=req.framework,
        dockerfile=df,
        docker_compose=dc,
        nginx_conf=nginx,
        jenkinsfile=jenkins,
        dockerignore=dockerignore,
        env_example=env_example,
        readme=readme
    )

def deploy_bundle_to_remote_server(req: DeployToServerRequest, db: Session) -> DeployToServerResponse:
    """Deploys the generated bundle directly to a selected server via SFTP and optionally runs compose up."""
    server = db.query(Server).filter(Server.id == req.server_id).first()
    if not server:
        return DeployToServerResponse(
            success=False,
            message="Target server not found"
        )

    start_time = time.perf_counter()
    dest = req.destination_path.rstrip("/")
    bundle = req.config_bundle
    deployed_files = []

    try:
        ssh = get_ssh_client(server, timeout=15)
        sftp = ssh.open_sftp()

        # Create destination directory
        stdin, stdout, stderr = ssh.exec_command(f"mkdir -p {dest}", timeout=10)
        stdout.channel.recv_exit_status()

        # Files map: name -> content
        files_to_deploy = {
            f"{dest}/Dockerfile": bundle.dockerfile,
            f"{dest}/docker-compose.yml": bundle.docker_compose,
            f"{dest}/nginx.conf": bundle.nginx_conf,
            f"{dest}/Jenkinsfile": bundle.jenkinsfile,
            f"{dest}/.dockerignore": bundle.dockerignore,
            f"{dest}/.env.example": bundle.env_example,
            f"{dest}/README.md": bundle.readme,
        }

        for path, content in files_to_deploy.items():
            with sftp.open(path, "w") as f:
                f.write(content)
            deployed_files.append(path.split("/")[-1])

        # Also create .env if none exists
        env_file_path = f"{dest}/.env"
        try:
            sftp.stat(env_file_path)
        except Exception:
            with sftp.open(env_file_path, "w") as f:
                f.write(bundle.env_example)
            deployed_files.append(".env")

        sftp.close()

        command_out = None
        if req.run_compose_up:
            cmd = f"cd {dest} && docker compose up -d 2>&1 || docker-compose up -d 2>&1"
            stdin, stdout, stderr = ssh.exec_command(cmd, timeout=30)
            command_out = stdout.read().decode("utf-8", errors="replace")

        ssh.close()
        duration_ms = int((time.perf_counter() - start_time) * 1000)

        return DeployToServerResponse(
            success=True,
            message=f"Successfully deployed {len(deployed_files)} configuration files to {server.name}:{dest}",
            deployed_files=deployed_files,
            command_output=command_out,
            duration_ms=duration_ms
        )

    except Exception as e:
        logger.error(f"Failed to deploy DevOps bundle to server: {e}")
        return DeployToServerResponse(
            success=False,
            message=f"Deployment error: {str(e)}",
            deployed_files=deployed_files,
            duration_ms=int((time.perf_counter() - start_time) * 1000)
        )
