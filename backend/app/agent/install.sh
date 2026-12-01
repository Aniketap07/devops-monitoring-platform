#!/usr/bin/env bash
# ==============================================================================
# DevOpsHub Agent One-Line Automated Installer for Linux / Ubuntu / Debian
# ==============================================================================
set -e

SERVER_URL=""
AGENT_TOKEN=""
INTERVAL=15

# Parse arguments
while [[ "$#" -gt 0 ]]; do
    case $1 in
        --server) SERVER_URL="$2"; shift ;;
        --token) AGENT_TOKEN="$2"; shift ;;
        --interval) INTERVAL="$2"; shift ;;
        *) echo "Unknown parameter passed: $1"; exit 1 ;;
    esac
    shift
done

if [ -z "$SERVER_URL" ] || [ -z "$AGENT_TOKEN" ]; then
    echo "Usage: curl -sSL <URL>/api/agent/install.sh | sudo bash -s -- --server <HUB_URL> --token <TOKEN>"
    exit 1
fi

echo "=================================================="
echo " Installing DevOpsHub Monitoring Agent..."
echo " Server URL: $SERVER_URL"
echo " Token:      ${AGENT_TOKEN:0:8}..."
echo " Interval:   ${INTERVAL}s"
echo "=================================================="

# Check root privileges
if [ "$EUID" -ne 0 ]; then
    echo "Error: Please run as root or with sudo."
    exit 1
fi

# 1. Ensure Python 3 is installed
if ! command -v python3 &> /dev/null; then
    echo "Python 3 not found. Installing python3..."
    if command -v apt-get &> /dev/null; then
        apt-get update -y && apt-get install -y python3
    elif command -v yum &> /dev/null; then
        yum install -y python3
    fi
fi

# 2. Setup install directory
INSTALL_DIR="/opt/devopshub-agent"
mkdir -p "$INSTALL_DIR"

# 3. Download agent script from central hub
echo "Downloading agent script..."
curl -sSL "$SERVER_URL/api/agent/devopshub_agent.py" -o "$INSTALL_DIR/devopshub_agent.py"
chmod +x "$INSTALL_DIR/devopshub_agent.py"

# 4. Write environment configuration
cat <<EOF > /etc/devopshub-agent.env
DEVOPSHUB_SERVER_URL=$SERVER_URL
DEVOPSHUB_AGENT_TOKEN=$AGENT_TOKEN
DEVOPSHUB_INTERVAL_SECONDS=$INTERVAL
DEVOPSHUB_CHECK_DOCKER=true
DEVOPSHUB_SERVICES=nginx,apache2,mysql,mariadb,postgresql,docker,ssh,sshd,redis,redis-server
EOF
chmod 600 /etc/devopshub-agent.env

# 5. Create Systemd Service for auto-restart on boot
cat <<EOF > /etc/systemd/system/devopshub-agent.service
[Unit]
Description=DevOpsHub Lightweight Server Monitoring Agent
After=network.target

[Service]
Type=simple
EnvironmentFile=/etc/devopshub-agent.env
ExecStart=/usr/bin/python3 $INSTALL_DIR/devopshub_agent.py
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF

# 6. Reload systemd, enable and start service
echo "Starting devopshub-agent systemd service..."
systemctl daemon-reload
systemctl enable devopshub-agent.service
systemctl restart devopshub-agent.service

sleep 2
if systemctl is-active --quiet devopshub-agent.service; then
    echo "=================================================="
    echo " DevOpsHub Agent successfully installed and running!"
    echo " Status: $(systemctl is-active devopshub-agent.service)"
    echo " Logs:   journalctl -u devopshub-agent.service -f"
    echo "=================================================="
else
    echo "Warning: Agent service started but may have reported an error. Check: journalctl -u devopshub-agent.service"
fi
