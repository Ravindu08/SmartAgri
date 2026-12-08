@echo off
setlocal
title SmartAgri Launcher
cls
set "ROOT=%~dp0"

echo.
echo  ============================================================
echo    SmartAgri - Starting all services
echo  ============================================================
echo.

REM --- Stop if a port is already taken -------------------------------------
for %%P in (8000 8001 5173) do (
    netstat -ano 2>nul | findstr /R /C:":%%P .*LISTENING" >nul
    if not errorlevel 1 (
        echo  [!] Port %%P is already in use.
        echo      Run stop-services.bat first, then try again.
        echo.
        pause
        exit /b 1
    )
)

REM --- Start the Docker database, only if backend\.env uses it (port 5434) --
findstr /R /C:"^DATABASE_URL=.*:5434/" "%ROOT%backend\.env" >nul 2>&1
if errorlevel 1 goto database_ready
docker info >nul 2>&1
if errorlevel 1 (
    echo  [!] Docker Desktop is not running, and the database is inside it.
    echo      Start Docker Desktop, wait until it is ready, then try again.
    echo.
    pause
    exit /b 1
)
echo  Starting the database       - port 5434
docker compose -f "%ROOT%docker-compose.dev-db.yml" up -d --wait --wait-timeout 90
if errorlevel 1 (
    echo.
    echo  [!] The database did not start. See the message above.
    echo.
    pause
    exit /b 1
)
echo        ok  Database
echo.
:database_ready

echo  [1/3] Starting Backend API   - port 8000
start "SmartAgri - Backend :8000" "%ROOT%_run_backend.bat"
echo  [2/3] Starting ML Service    - port 8001
start "SmartAgri - ML Service :8001" "%ROOT%_run_ml.bat"

REM --- Wait until both answer /health (up to 90 seconds) --------------------
echo.
echo  Waiting for the backend and the ML service to answer...
call :wait_for "http://127.0.0.1:8000/health" "Backend API" || goto failed
call :wait_for "http://127.0.0.1:8001/health" "ML Service" || goto failed

echo  [3/3] Starting Frontend      - port 5173
start "SmartAgri - Frontend :5173" "%ROOT%_run_frontend.bat"
call :wait_for "http://localhost:5173/" "Frontend" || goto failed

echo.
echo  ============================================================
echo    All services are running.
echo.
echo    Website      :  http://localhost:5173
echo    Backend API  :  http://localhost:8000
echo    ML Service   :  http://localhost:8001
echo.
echo    Run stop-services.bat to shut everything down.
echo  ============================================================
echo.
pause
exit /b 0

:failed
echo.
echo  [!] A service did not start. Look at its window for the error,
echo      then run stop-services.bat before trying again.
echo.
pause
exit /b 1

REM --- :wait_for URL NAME - polls the URL every 2 seconds, 45 tries ---------
:wait_for
set /a TRIES=0
:wait_loop
curl.exe -s -o nul -m 2 "%~1" >nul 2>&1
if not errorlevel 1 (
    echo        ok  %~2
    exit /b 0
)
set /a TRIES+=1
if %TRIES% geq 45 (
    echo        [!] %~2 did not answer at %~1
    exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait_loop
