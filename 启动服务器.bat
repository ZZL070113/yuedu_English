@echo off
chcp 65001 >nul
title 悦读英语 - 本地服务器
cd /d "%~dp0"

echo ========================================
echo   悦读英语 本地服务器
echo ========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未检测到 Node.js，请先安装 Node.js 18 或更高版本。
  echo        下载地址：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\mysql2" (
  echo [提示] 首次运行，正在安装依赖（mysql2）...
  call npm install --no-audit --no-fund
  echo.
)

node "server\server.js"

echo.
echo 服务器已停止。
pause
