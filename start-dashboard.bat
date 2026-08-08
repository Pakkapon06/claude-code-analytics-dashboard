@echo off
setlocal
title Claude Code Analytics Dashboard

REM --- Start the dashboard dev server and open it in the browser ---
cd /d "%~dp0"

echo Starting Claude Code Analytics Dashboard...
echo.

REM Install dependencies on first run
if not exist "node_modules" (
    echo First run detected - installing dependencies...
    call npm install
    echo.
)

REM Open the browser after a short delay (server needs a moment to boot)
start "" /b cmd /c "timeout /t 3 /nobreak >nul & start http://localhost:3000/"

REM Run the dev server (LAN-accessible so you can open it from your phone too)
call npm run dev:network

endlocal
