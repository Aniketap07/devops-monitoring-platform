# DevOpsHub (MVP)

A lightweight, self-hosted DevOps dashboard designed to manage Linux servers, monitor CPU/RAM/Disk/Swap resource utilization in real time, and inspect/control Docker container lifecycles.

---

## 🌟 Key Features

1. **Operations Dashboard**
   - Cluster summary metrics: Total Servers, Online Servers, Offline Servers.
   - Cluster-wide average CPU and RAM utilization gauges.
   - Comprehensive Server Monitoring Table with real-time search, CPU/RAM/Disk progress bars, uptime, and quick test actions.
   - Docker ecosystem snapshot and operational audit log stream.

2. **Server Management**
   - Register Linux servers with friendly names, IP/FQDN, SSH port, and username.
   - Support for both Password and SSH Private Key (RSA, Ed25519, ECDSA) authentication.
   - **Zero-Credential Exposure**: Sensitive credentials (passwords and private keys) are encrypted at rest with Fernet (AES-256) and are **never** returned across any API endpoint.
   - One-click SSH connection testing with round-trip latency (ms) and remote OS identification.
   - Update server settings and safely delete servers with confirmation dialogs.

3. **Server Monitoring (Telemetry Engine)**
   - Live metrics collection: CPU %, RAM (used/total/percent), Root Disk (used/total/percent), Swap space, Server Uptime, OS kernel & distribution info, and 1m/5m/15m Load Averages.
   - SSH-based diagnostic execution (`uname`, `/proc/uptime`, `free -m`, `df -m /`, `/proc/stat`, `/proc/swaps`).
   - Local system monitoring fallback via `psutil` when managing the host machine (`127.0.0.1` / `localhost`).
   - Configurable timeout and robust connection error recovery.
   - Real-time auto-polling telemetry modal with 5-second cadence and live graphs.

4. **Docker Container Management**
   - Register local and remote Docker host endpoints.
   - List containers with container ID, status (running/exited), image tag, and exposed port mappings.
   - Container Lifecycle actions: **Start**, **Stop**, and **Restart** containers with instant feedback.
   - Interactive Container Log Viewer with terminal dark styling, live refresh, and auto-scroll.
   - Secured backend proxy: The raw Docker daemon socket is never exposed directly to client browsers.

5. **Operational Audit Trail & Security**
   - Persistent audit log tracking all operational actions (`SERVER_CREATE`, `SERVER_DELETE`, `CONTAINER_START`, `CONTAINER_STOP`, `SSH_TEST`, etc.).
   - Input validation using strict Pydantic v2 schemas.
   - Protection against arbitrary shell injection by using fixed, parameterized command templates.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons |
| **Backend** | Python 3.13, FastAPI, SQLAlchemy 2.0, SQLite |
| **Monitoring** | Paramiko SSH, `psutil`, Python Docker SDK |
| **Security** | Cryptography (Fernet AES-256-CBC with HMAC-SHA256) |
| **Infrastructure** | Docker, Multi-Stage Dockerfile, Nginx Reverse Proxy, Docker Compose |

---

## 🚀 Quickstart Deployment

### Option 1: Docker Compose (Recommended Production Setup)

1. Clone or navigate to the repository directory:
   ```bash
   cd DevOps
   ```

2. Generate an environment file:
   ```bash
   cp .env.example .env
   ```

3. Launch the stack:
   ```bash
   docker compose up -d --build
   ```

4. Access the web interface:
   - **Frontend UI**: [http://localhost:3000](http://localhost:3000)
   - **Backend API Docs (Swagger)**: [http://localhost:8000/docs](http://localhost:8000/docs)
   - **Healthcheck**: [http://localhost:8000/api/health](http://localhost:8000/api/health)

---

### Option 2: Local Development Setup

#### 1. Backend Setup
```bash
cd backend

# Create and activate virtual environment
python -m venv venv
# On Windows:
venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Run backend development server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

#### 2. Frontend Setup
```bash
cd frontend

# Install packages
npm install

# Start Vite dev server with proxy to backend
npm run dev
```
Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 📡 REST API Documentation

### 1. Health & System
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Healthcheck, cluster count, and runtime status |
| `GET` | `/api/settings` | Current runtime settings, demo mode state, OS specs |
| `POST` | `/api/settings/toggle-demo` | Toggles demo telemetry simulation mode |

### 2. Server Management
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/servers` | List all registered servers (credentials omitted) |
| `POST` | `/api/servers` | Register new server (credentials encrypted at rest) |
| `GET` | `/api/servers/{id}` | Retrieve details for a specific server |
| `PUT` | `/api/servers/{id}` | Update server details and/or update credentials |
| `DELETE` | `/api/servers/{id}` | Delete a registered server |
| `POST` | `/api/servers/{id}/test-connection` | Run SSH handshake, test latency & verify credentials |
| `GET` | `/api/servers/{id}/metrics` | Fetch real-time CPU, RAM, Disk, Swap & Uptime telemetry |

### 3. Docker Management
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/docker/hosts` | List registered Docker daemon hosts |
| `POST` | `/api/docker/hosts` | Register a new Docker host endpoint |
| `GET` | `/api/docker/hosts/{id}/containers` | List all containers on the specified host |
| `POST` | `/api/docker/containers/{id}/start` | Start a stopped container |
| `POST` | `/api/docker/containers/{id}/stop` | Gracefully stop a running container |
| `POST` | `/api/docker/containers/{id}/restart` | Restart a container |
| `GET` | `/api/docker/containers/{id}/logs` | Stream recent container logs (tail parameter supported) |

### 4. Operational Audit
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/audit-logs` | Retrieve recent operational event records |

---

## 🔒 Security Design

1. **Zero Credential Exposure**:
   - The database stores passwords and SSH keys encrypted with `cryptography.fernet.Fernet`.
   - The Pydantic output model `ServerResponse` strictly omits passwords and keys, returning only `has_credential: bool`.
2. **Command Injection Prevention**:
   - No user input is ever concatenated into shell execution strings.
   - Remote diagnostics use predefined static diagnostic commands.
3. **Docker Socket Isolation**:
   - The browser never communicates with the Docker socket directly.
   - All lifecycle commands pass through an authenticated, validated FastAPI proxy layer.
4. **Resilient Timeouts**:
   - SSH operations enforce a strict 5-second socket timeout to prevent hung worker threads.

---

## 🧪 Automated Test Results

The backend includes a comprehensive pytest test suite covering encryption, API serialization, SSH connection routines, Docker lifecycle, and audit trail:

```bash
backend/venv/Scripts/python -m pytest tests -v
```

Output:
```text
tests/test_api.py::test_health PASSED                         [ 16%]
tests/test_api.py::test_crypto_fernet PASSED                  [ 33%]
tests/test_api.py::test_list_servers PASSED                   [ 50%]
tests/test_api.py::test_create_and_delete_server PASSED       [ 66%]
tests/test_api.py::test_docker_containers PASSED              [ 83%]
tests/test_api.py::test_audit_logs PASSED                     [100%]

======================== 6 passed in 12.07s ========================
```

Frontend production build check:
```bash
cd frontend && npm run build
```
Output:
```text
✓ 2136 modules transformed.
dist/index.html                   0.45 kB
dist/assets/index-CbGd0Tu_.css   38.96 kB
dist/assets/index-Drz0Y0bE.js   299.09 kB
✓ built in 324ms
```

---

## 📋 Current Limitations & Future Roadmap

As an MVP release, the following items are intentionally deferred:
- **RBAC & Multi-User Authentication**: The `users` table is structured and ready for JWT/OAuth2 integration.
- **Persistent Metric Timeseries**: Current metrics are real-time point-in-time snapshots. Long-term metrics graphing (Prometheus/InfluxDB) can be added in v2.
- **WebSocket Streaming**: Logs currently poll on demand. Future iterations will support WebSocket streaming for sub-second log tailing.
- **Advanced Agent-Based Monitoring**: Remote nodes are queried agentlessly over SSH. Optional lightweight node exporters can be supported in future versions.
