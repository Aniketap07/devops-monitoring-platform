@echo off
title DevOpsHub Central Server Launcher
echo ==========================================================
echo Starting DevOpsHub Monitoring System & Control Plane...
echo ==========================================================

cd /d "%~dp0"

REM 1. Start FastAPI Backend on 0.0.0.0:8000
start "DevOpsHub Backend (FastAPI)" cmd /k "backend\venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload"

REM 2. Start Vite Frontend on 0.0.0.0:5173
start "DevOpsHub Frontend (Vite)" cmd /k "cd frontend && npm run dev -- --host 0.0.0.0 --port 5173"

echo.
echo ==========================================================
echo DevOpsHub is now running continuously!
echo Local URL:       http://localhost:5173/
echo Network URL:     http://192.168.1.83:5173/
echo API Backend:     http://192.168.1.83:8000/api/dashboard/summary
echo API Docs:        http://192.168.1.83:8000/docs
echo Agent Installer: http://192.168.1.83:8000/api/agent/install.sh
echo ==========================================================
echo Keep the launched terminal windows open to keep the system online.
