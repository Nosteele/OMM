@echo off
rem OMM dev launcher for Windows. Double-click it, or run "start-omm.bat --reset" to wipe and reload the database.
rem Starts Postgres in Podman (or Docker), loads the player seed on first run, then runs the API
rem and opens http://localhost:5080. Close this window or press Ctrl+C to stop the API.
setlocal
cd /d "%~dp0server" || goto :fail

where podman >nul 2>nul
if %errorlevel%==0 (
  set ENGINE=podman
  podman machine start >nul 2>nul
  podman compose version >nul 2>nul
  if not errorlevel 1 (
    set "COMPOSE=podman compose"
  ) else (
    where podman-compose >nul 2>nul
    if errorlevel 1 (
      echo Podman is installed but has no compose tool. In Podman Desktop, open Settings ^> Resources ^> Compose and click Setup.
      goto :fail
    )
    set "COMPOSE=podman-compose"
  )
) else (
  where docker >nul 2>nul
  if errorlevel 1 (
    echo Neither Podman nor Docker was found. Install Podman Desktop: https://podman-desktop.io
    goto :fail
  )
  set ENGINE=docker
  set "COMPOSE=docker compose"
)

where dotnet >nul 2>nul
if errorlevel 1 (
  echo .NET 8 SDK not found. Install it from https://dotnet.microsoft.com/download/dotnet/8.0
  goto :fail
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found ^(the server uses it to sim league matches^). Install it from https://nodejs.org
  goto :fail
)

if /i "%~1"=="--reset" (
  echo Resetting the database...
  %COMPOSE% down -v
)

echo Starting Postgres with %ENGINE%...
%COMPOSE% up -d
if errorlevel 1 (
  echo Could not start the database.
  goto :fail
)

echo Waiting for the database ^(the first start loads 12,000 players, about 30-60 seconds^)...
set /a tries=0
:wait
%COMPOSE% exec -T db pg_isready -h localhost -U postgres -d omm >nul 2>nul
if not errorlevel 1 goto :ready
set /a tries+=1
if %tries% geq 120 (
  echo The database did not come up. See: %COMPOSE% logs db
  goto :fail
)
timeout /t 2 /nobreak >nul
goto :wait

:ready
echo Database ready.
rem Bring an older database up to date ^(safe to run every time^).
for %%D in (omm omm_test) do %COMPOSE% exec -T db psql -q -U postgres -d %%D -c "set client_min_messages = warning" -f /docker-entrypoint-initdb.d/04-matches.sql -f /docker-entrypoint-initdb.d/05-league.sql -f /docker-entrypoint-initdb.d/06-draft-plan.sql >nul 2>nul
start "" cmd /c "timeout /t 8 /nobreak >nul & start http://localhost:5080"
echo Starting the OMM API on http://localhost:5080 ^(Ctrl+C to stop^)...
dotnet run --project src/Omm.Api
pause
exit /b 0

:fail
echo.
pause
exit /b 1
