// PM2 Process Manager Ecosystem File
// Keeps DevOpsHub live 24/7 on Windows & Linux with auto-restart on crashes or reboots.

const path = require('path');
const isWindows = process.platform === 'win32';

const pythonExecutable = isWindows
  ? path.join(__dirname, 'backend', 'venv', 'Scripts', 'python.exe')
  : path.join(__dirname, 'backend', 'venv', 'bin', 'python');

module.exports = {
  apps: [
    {
      name: 'devopshub-backend',
      script: pythonExecutable,
      args: '-m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000',
      cwd: __dirname,
      autorestart: true,
      watch: false,
      max_memory_restart: '800M',
      env: {
        PYTHONUNBUFFERED: '1',
        PORT: 8000
      },
      error_file: path.join(__dirname, 'logs', 'backend-err.log'),
      out_file: path.join(__dirname, 'logs', 'backend-out.log'),
      time: true
    },
    {
      name: 'devopshub-frontend',
      script: isWindows ? 'npm.cmd' : 'npm',
      args: 'run dev -- --host 0.0.0.0 --port 5173',
      cwd: path.join(__dirname, 'frontend'),
      autorestart: true,
      watch: false,
      max_memory_restart: '800M',
      env: {
        NODE_ENV: 'development',
        PORT: 5173
      },
      error_file: path.join(__dirname, 'logs', 'frontend-err.log'),
      out_file: path.join(__dirname, 'logs', 'frontend-out.log'),
      time: true
    }
  ]
};
