@echo off
setlocal
cd /d "%~dp0"

set "HUIYU_PORT=3001"
set "HUIYU_DATA_DIR=%~dp0preview-data"

echo.
echo   Huiyu Preview
echo   Local:  http://127.0.0.1:3001
echo   Data:   %HUIYU_DATA_DIR%
echo   This does NOT touch the live Railway site.
echo.

start "" "http://127.0.0.1:3001"

where node >nul 2>nul
if not errorlevel 1 (
  node server.js
  goto :done
)

set "BUNDLED_NODE=C:\Users\33925\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if exist "%BUNDLED_NODE%" (
  "%BUNDLED_NODE%" server.js
  goto :done
)

echo Node.js not found. Install Node.js 20+ or edit preview.cmd.
pause

:done
endlocal
