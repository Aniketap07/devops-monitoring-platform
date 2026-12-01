#!/usr/bin/env bash
# ==============================================================================
# DevOpsHub Automated Ubuntu Linux Deployment Script
# Supports: Ubuntu 20.04 LTS, 22.04 LTS, 24.04 LTS
# ==============================================================================

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${CYAN}==========================================================${NC}"
echo -e "${CYAN}      DevOpsHub Automated Ubuntu Linux Deployer          ${NC}"
echo -e "${CYAN}==========================================================${NC}"

# 1. Require root / sudo
if [ "$(id -u)" -ne 0 ]; then
    echo -e "${RED}Error: Please run as root (e.g. sudo bash deploy_ubuntu.sh)${NC}"
    exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="/opt/devopshub"

echo -e "${YELLOW}[1/6] Updating system & installing dependencies...${NC}"
apt-get update -y
apt-get install -y python3 python3-pip python3-venv nodejs npm nginx curl git ufw

# If node version is older than 18, install Node.js LTS via NodeSource
NODE_MAJOR=$(node -v 2>/dev/null | cut -d'.' -f1 | tr -d 'v' || echo "0")
if [ "$NODE_MAJOR" -lt 18 ]; then
    echo -e "${YELLOW}Upgrading Node.js to LTS (v20)...${NC}"
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y nodejs
fi

# 2. Copy application to /opt/devopshub if not already there
if [ "$APP_DIR" != "$TARGET_DIR" ]; then
    echo -e "${YELLOW}[2/6] Syncing project files to ${TARGET_DIR}...${NC}"
    mkdir -p "$TARGET_DIR"
    rsync -av --exclude 'backend/venv' --exclude 'frontend/node_modules' --exclude '.git' "$APP_DIR/" "$TARGET_DIR/"
fi

cd "$TARGET_DIR"

# 3. Setup Backend Virtual Environment & Dependencies
echo -e "${YELLOW}[3/6] Setting up Python backend virtual environment...${NC}"
cd "$TARGET_DIR/backend"
if [ ! -d "venv" ]; then
    python3 -m venv venv
fi
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
deactivate

# 4. Build Frontend for Production
echo -e "${YELLOW}[4/6] Installing frontend dependencies & building production bundle...${NC}"
cd "$TARGET_DIR/frontend"
npm install
npm run build

# 5. Configure systemd Service for Backend
echo -e "${YELLOW}[5/6] Configuring systemd background service for FastAPI...${NC}"
cat << 'EOF' > /etc/systemd/system/devopshub-backend.service
[Unit]
Description=DevOpsHub FastAPI Backend & Monitoring Engine
After=network.target network-online.target
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory=/opt/devopshub/backend
Environment="PATH=/opt/devopshub/backend/venv/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin"
Environment="PYTHONUNBUFFERED=1"
ExecStart=/opt/devopshub/backend/venv/bin/python -m uvicorn app.main:app --app-dir /opt/devopshub/backend --host 127.0.0.1 --port 8000 --workers 2

Restart=always
RestartSec=5s
LimitNOFILE=65536
TimeoutStopSec=15s

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable devopshub-backend.service
systemctl restart devopshub-backend.service

# 6. Configure Nginx
echo -e "${YELLOW}[6/6] Configuring Nginx reverse proxy...${NC}"
cp "$TARGET_DIR/systemd/nginx-devopshub.conf" /etc/nginx/sites-available/devopshub

# Remove default site if present
if [ -f /etc/nginx/sites-enabled/default ]; then
    rm -f /etc/nginx/sites-enabled/default
fi

# Enable devopshub site
ln -sf /etc/nginx/sites-available/devopshub /etc/nginx/sites-enabled/devopshub

# Test and reload Nginx
nginx -t
systemctl restart nginx

# 7. Configure Firewall (UFW)
echo -e "${YELLOW}Configuring UFW firewall...${NC}"
ufw allow 'Nginx Full' || true
ufw allow OpenSSH || true

# Get Server Public IP
SERVER_IP=$(curl -s -4 ifconfig.me || hostname -I | awk '{print $1}')

echo ""
echo -e "${GREEN}==========================================================${NC}"
echo -e "${GREEN}       DevOpsHub is now LIVE on Ubuntu Server!           ${NC}"
echo -e "${GREEN}==========================================================${NC}"
echo -e "Web Dashboard:    ${CYAN}http://${SERVER_IP}/${NC}"
echo -e "Backend API Docs: ${CYAN}http://${SERVER_IP}/docs${NC}"
echo ""
echo -e "${YELLOW}Management Commands:${NC}"
echo -e "  Check Backend Status:  ${CYAN}systemctl status devopshub-backend${NC}"
echo -e "  Check Nginx Status:    ${CYAN}systemctl status nginx${NC}"
echo -e "  View Live Backend Log: ${CYAN}journalctl -u devopshub-backend -f${NC}"
echo -e "  Restart Backend:       ${CYAN}systemctl restart devopshub-backend${NC}"
echo ""
echo -e "${YELLOW}Optional: Add Free SSL Certificate (HTTPS):${NC}"
echo -e "  apt-get install -y certbot python3-certbot-nginx"
echo -e "  certbot --nginx -d yourdomain.com"
echo -e "${GREEN}==========================================================${NC}"
