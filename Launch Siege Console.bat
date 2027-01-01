
@echo off
title Hold Until Dawn - Siege Command Console
cd /d "%~dp0"
echo Starting Hold Until Dawn...
echo Keep this window open during the siege.
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo Node.js is not installed. Please install Node.js first.
    pause
    exit /b 1
)

start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3000"
call npm.cmd start
pause
