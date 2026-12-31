@echo off
setlocal
cd /d "%~dp0"

echo ========================================================
echo   HoneyClash Online - Production Publish Tool
echo   Usage:
echo     publish.bat           (patch bump: e.g. 1.0.0 -^> 1.0.1)
echo     publish.bat minor     (minor bump: e.g. 1.0.0 -^> 1.1.0)
echo     publish.bat major     (major bump: e.g. 1.0.0 -^> 2.0.0)
echo     publish.bat same      (redeploy current version)
echo     publish.bat 1.2.3     (set explicit semver)
echo ========================================================

set "BUMP=%~1"
if "%BUMP%"=="" set "BUMP=patch"

node scripts\deploy.mjs %BUMP%
if errorlevel 1 (
  echo.
  echo [ERROR] Publish failed! Check the log above.
  exit /b 1
)

echo.
echo [SUCCESS] https://honeyclush.truncgil.com is live!
endlocal
