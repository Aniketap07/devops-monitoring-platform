@echo off
title DevOpsHub Live Background Service (PM2)
echo ==========================================================
echo Starting DevOpsHub 24/7 Background Service with PM2...
echo ==========================================================

cd /d "%~dp0"

REM Create logs directory if not exists
if not exist "logs" mkdir logs

REM 1. Start or Reload services via PM2
call pm2 start ecosystem.config.cjs

REM 2. Save PM2 list so services restart on system boot
call pm2 save

echo.
echo ==========================================================
echo DevOpsHub is now running in the BACKGROUND 24/7!
echo You can safely close this terminal window.
echo.
echo Dashboard URL: http://localhost:5173
echo API URL:       http://localhost:8000/api/dashboard/summary
echo.
echo Useful Commands:
echo   pm2 status          - Check running status
echo   pm2 logs            - Stream real-time logs
echo   pm2 restart all     - Restart both services
echo   pm2 stop all        - Stop services
echo ==========================================================
pause
