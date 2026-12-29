@echo off
chcp 65001 >nul
title Agent Skillbook
set "SERVICE=%~dp0src\server.mjs"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo Node.js not found. Please install Node.js 20 or newer and run this file again.
  echo.
  pause
  exit /b 1
)
if not exist "%SERVICE%" (
  echo.
  echo Local service not found: "%SERVICE%"
  echo Keep the src folder next to this launcher.
  echo.
  pause
  exit /b 1
)
echo.
echo Starting Agent Skillbook local service...
echo The browser will open automatically; progress and outputs save to your knowledge base.
echo Keep this window open while using the page. Press Ctrl+C to stop.
echo.
node "%SERVICE%" %*
if errorlevel 1 pause
