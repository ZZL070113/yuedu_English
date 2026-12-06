@echo off
chcp 65001 >nul
cd /d "%~dp0"
title YueDu English - Users
node "server\tools\db-users.js"
echo.
pause
