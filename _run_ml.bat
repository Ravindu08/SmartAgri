@echo off
title SmartAgri - ML Service :8001
cd /d "%~dp0backend"
REM Always the pinned virtual environment (see backend\uv.lock).
if not exist ".venv\Scripts\python.exe" (
    echo  [!] backend\.venv is missing. Double-click setup.bat first.
    pause
    exit /b 1
)
".venv\Scripts\python.exe" -m uvicorn ml_service.app:app --host 127.0.0.1 --port 8001 --reload
