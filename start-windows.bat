@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version, install it, then run this file again.
  start https://nodejs.org
  pause
  exit /b
)
if not exist node_modules call npm install --omit=dev
start "" cmd /c "timeout /t 4 >nul & start http://localhost:3000"
call npm start
pause
