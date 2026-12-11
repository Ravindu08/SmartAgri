@echo off
setlocal
title SmartAgri Setup
set "ROOT=%~dp0"

echo.
echo  SmartAgri - Setup
echo.

REM --- A running service locks files in backend\.venv -----------------------
for %%P in (8000 8001 5173) do (
    netstat -ano 2>nul | findstr /R /C:":%%P .*LISTENING" >nul
    if not errorlevel 1 (
        echo  [!] Port %%P is in use. Run stop-services.bat first.
        goto failed
    )
)

set "UV=uv"
where uv >nul 2>&1
if errorlevel 1 set "UV=%USERPROFILE%\.local\bin\uv.exe"
"%UV%" --version >nul 2>&1
if errorlevel 1 (
    echo  [!] uv is not installed. See https://docs.astral.sh/uv/
    goto failed
)
where npm >nul 2>&1
if errorlevel 1 (
    echo  [!] Node.js is not installed. See https://nodejs.org/
    goto failed
)

echo  Installing Python and the backend packages ...
cd /d "%ROOT%backend"
"%UV%" sync --locked
if errorlevel 1 goto failed

echo.
echo  Installing the frontend packages ...
cd /d "%ROOT%frontend"
call npm ci
if errorlevel 1 goto failed

echo.
echo  Installing the commit checks ...
cd /d "%ROOT%backend"
"%UV%" run --no-sync pre-commit install
if errorlevel 1 echo  [!] The commit checks were not installed.

REM --- The e-mail worker's image, only if backend\.env turns the queue on ---
findstr /R /C:"^REDIS_URL=.*:6381" "%ROOT%backend\.env" >nul 2>&1
if errorlevel 1 goto worker_done
echo.
echo  Building the e-mail worker ...
docker compose -f "%ROOT%docker-compose.dev-db.yml" build worker
if errorlevel 1 echo  [!] The worker was not built. Is Docker Desktop running?
:worker_done

echo.
if not exist "%ROOT%backend\.env" echo  [!] backend\.env is missing. Copy backend\.env.example and fill it in.
echo  Setup finished. Start the app with start-services.bat.
echo.
pause
exit /b 0

:failed
echo.
echo  Setup did not finish.
echo.
pause
exit /b 1
