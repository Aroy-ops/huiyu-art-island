@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if not errorlevel 1 (
  echo Starting Huiyu with system Node.js...
  node server.js
  goto :done
)

set "BUNDLED_NODE=C:\Users\33925\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if exist "%BUNDLED_NODE%" (
  echo Starting Huiyu with bundled Node.js...
  "%BUNDLED_NODE%" server.js
  goto :done
)

echo.
echo Node.js not found. Please install Node.js 20+ or set the path in start.cmd.
echo.

:done
pause
