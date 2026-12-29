@echo off
setlocal
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-hidden.ps1"
timeout /t 1 /nobreak >nul
start "" "http://127.0.0.1:8799/"
exit /b 0
