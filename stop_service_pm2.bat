@echo off
title Stop DevOpsHub Background Services
cd /d "%~dp0"
echo Stopping DevOpsHub background services...
call pm2 stop devopshub-backend devopshub-frontend
call pm2 delete devopshub-backend devopshub-frontend
call pm2 save
echo DevOpsHub services stopped.
pause
