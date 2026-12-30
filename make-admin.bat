@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Type the email of the account you created in the app, then press Enter.
set /p "EMAIL=Email: "
node --disable-warning=ExperimentalWarning server/make-admin.js "%EMAIL%"
pause
