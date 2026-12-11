@echo off
setlocal
title SmartAgri - Stop Services
cls

echo.
echo  ============================================================
echo    SmartAgri - Stopping all services
echo  ============================================================
echo.

REM --- Step 1: stop the service windows by their command line ---------------
REM (window titles change while a program runs, so they are not reliable)
echo  Closing service windows...
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -match '_run_(backend|ml|frontend)\.bat' -and $_.CommandLine -like '*%~dp0*' } | ForEach-Object { taskkill /F /T /PID $_.ProcessId 2>$null | Out-Null }"

timeout /t 1 /nobreak >nul

REM --- Step 2: stop anything still listening on the three ports -------------
echo  Cleaning up leftover processes on ports 8000, 8001, 5173...
for %%P in (8000 8001 5173) do (
    for /f "tokens=5" %%i in ('netstat -ano 2^>nul ^| findstr /R /C:":%%P .*LISTENING"') do (
        if not "%%i"=="0" taskkill /F /T /PID %%i >nul 2>&1
    )
)

timeout /t 1 /nobreak >nul

REM --- Stop the Docker containers, only if backend\.env uses them ----------
REM "stop" keeps the data. Never use "down -v": the volume IS the data.
findstr /R /C:"^DATABASE_URL=.*:5434/" /C:"^REDIS_URL=.*:6381" "%~dp0backend\.env" >nul 2>&1
if errorlevel 1 goto docker_done
docker info >nul 2>&1
if errorlevel 1 goto docker_done
echo  Stopping the Docker containers...
docker compose -f "%~dp0docker-compose.dev-db.yml" --profile queue stop
:docker_done

REM --- Step 3: check -------------------------------------------------------
echo.
set "REMAINING=0"
for %%P in (8000 8001 5173) do (
    netstat -ano 2>nul | findstr /R /C:":%%P .*LISTENING" >nul
    if not errorlevel 1 (
        echo  [!] Port %%P is still in use.
        set "REMAINING=1"
    )
)

if "%REMAINING%"=="0" (
    echo  All SmartAgri services stopped.
) else (
    echo.
    echo  Some ports are still in use. Try running this as Administrator.
)

echo.
pause
