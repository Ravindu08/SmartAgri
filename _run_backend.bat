@echo off
title SmartAgri - Backend :8000
cd /d "%~dp0backend"
REM Always the pinned virtual environment (see backend\uv.lock).
if not exist ".venv\Scripts\python.exe" (
    echo  [!] backend\.venv is missing. Double-click setup.bat first.
    pause
    exit /b 1
)
".venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
