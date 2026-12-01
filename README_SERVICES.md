# DevOpsHub 24/7 Live Service Setup

This guide explains how to keep DevOpsHub running **continuously 24/7** in the background with auto-restart on system boot.

---

## Option 1: Windows (Current Server / PC)

Since PM2 is already installed on this machine, you have a 1-click solution to run completely in the background without needing to keep command prompt windows open.

### Quick Start (Background Service)
Double-click or run from terminal:
```cmd
start_service_pm2.bat
```
This starts both the FastAPI Backend and Vite Frontend inside PM2 and saves the state. You can safely close all command prompt windows.

### Auto-Start on Windows Boot
Open PowerShell as Administrator and run:
```powershell
powershell -ExecutionPolicy Bypass -File .\register_windows_service.ps1
```
This registers a Windows Task Scheduler task that launches DevOpsHub automatically when Windows starts up.

### Useful PM2 Management Commands:
- Check service status: `pm2 status`
- View live streaming logs: `pm2 logs`
- Restart all services: `pm2 restart all`
- Stop all services: `stop_service_pm2.bat` or `pm2 stop all`

---

## Option 2: Linux Servers (`systemd`)

If you are running on or deploying to an Ubuntu/Debian/RHEL/CentOS Linux server, standard `systemd` service files are located in the `systemd/` directory.

### Quick 1-Command Installer
Run the installer script as root on your Linux server:
```bash
sudo bash systemd/install-services.sh
```

### What It Does:
1. Copies `devopshub-backend.service` to `/etc/systemd/system/` (starts FastAPI backend on port 8000).
2. Copies `devopshub-frontend.service` to `/etc/systemd/system/` (starts Frontend on port 5173).
3. Configures `Restart=always` and `RestartSec=5s` so services automatically revive if killed.
4. Enables `systemctl enable` so services auto-start on server boot.

### Service Commands:
```bash
# Check status
systemctl status devopshub-backend.service
systemctl status devopshub-frontend.service

# View live service logs
journalctl -u devopshub-backend.service -f
journalctl -u devopshub-frontend.service -f

# Restart services
sudo systemctl restart devopshub-backend.service
sudo systemctl restart devopshub-frontend.service
```

### Production Nginx Reverse Proxy (Optional)
To expose DevOpsHub on standard port 80/443:
```bash
sudo cp systemd/nginx-devopshub.conf /etc/nginx/sites-available/devopshub
sudo ln -s /etc/nginx/sites-available/devopshub /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```
