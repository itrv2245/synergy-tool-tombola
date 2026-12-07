@echo off
title Synergy Tool Tombola - NON CHIUDERE durante la serata
cd /d "%~dp0"
set ADMIN_PIN=1234
set PORT=3000
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js non e' installato. Scaricalo da https://nodejs.org ^(versione LTS^) e riprova.
  echo.
  pause
  exit /b
)
start "" "http://localhost:%PORT%/admin"
node server.js
pause
