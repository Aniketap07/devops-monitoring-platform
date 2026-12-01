#!/usr/bin/env bash
# ==============================================================================
# DevOpsHub Systemd Service Installer for Linux
# Ensures DevOpsHub runs 24/7 as a background service and auto-restarts on reboot.
# ==============================================================================

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=== DevOpsHub Service Installer ==="
echo "Application Directory: ${APP_DIR}"

if [ "$(id -u)" -ne 0 ]; then
    echo "Error: Please run this installer as root (e.g. sudo bash install-services.sh)"
    exit 1
fi

CURRENT_USER="${SUDO_USER:-root}"
echo "Configuring service under user: ${CURRENT_USER}"

# 1. Configure and copy devopshub-backend.service
echo "Configuring devopshub-backend.service..."
sed -e "s|/opt/devopshub|${APP_DIR}|g" \
    -e "s|User=root|User=${CURRENT_USER}|g" \
    "${SCRIPT_DIR}/devopshub-backend.service" > /etc/systemd/system/devopshub-backend.service

# 2. Configure and copy devopshub-frontend.service
echo "Configuring devopshub-frontend.service..."
sed -e "s|/opt/devopshub|${APP_DIR}|g" \
    -e "s|User=root|User=${CURRENT_USER}|g" \
    "${SCRIPT_DIR}/devopshub-frontend.service" > /etc/systemd/system/devopshub-frontend.service

# 3. Reload systemd daemon
echo "Reloading systemd daemon..."
systemctl daemon-reload

# 4. Enable services to start automatically on system boot
echo "Enabling services to start on boot..."
systemctl enable devopshub-backend.service
systemctl enable devopshub-frontend.service

# 5. Start / restart services immediately
echo "Starting services..."
systemctl restart devopshub-backend.service
systemctl restart devopshub-frontend.service

echo ""
echo "=========================================================="
echo "DevOpsHub Services successfully installed and started!"
echo "Backend Status:  systemctl status devopshub-backend.service"
echo "Frontend Status: systemctl status devopshub-frontend.service"
echo "View Logs:       journalctl -u devopshub-backend -f"
echo "=========================================================="
