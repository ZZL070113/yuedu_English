@echo off
chcp 65001 >nul
cd /d "%~dp0"
title YueDu English - Stats
node "server\tools\db-stats.js"
echo.
pause
