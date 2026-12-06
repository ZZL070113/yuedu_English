@echo off
chcp 65001 >nul
cd /d "%~dp0"

rem ---- locate node.exe: PATH first, then official install, then WorkBuddy bundled ----
set "NODE_BIN="
for /f "delims=" %%P in ('where node 2^>nul') do if not defined NODE_BIN set "NODE_BIN=%%P"
if not defined NODE_BIN if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_BIN if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_BIN=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_BIN if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_BIN=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_BIN (
  for /d %%D in ("%USERPROFILE%\.workbuddy\binaries\node\versions\*") do (
    if exist "%%D\node.exe" set "NODE_BIN=%%D\node.exe"
  )
)
if not defined NODE_BIN (
  echo [ERROR] Node.js not found on this computer.
  echo.
  echo   Install Node.js 20 or newer:  https://nodejs.org/
  echo   After installing, close this window and double-click again.
  echo.
  pause
  exit /b 1
)
title YueDu English - Stats
"%NODE_BIN%" "server\tools\db-stats.js"
echo.
pause
