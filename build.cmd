@echo off
setlocal
cd /d "%~dp0"
node build\run.cjs %*
if errorlevel 1 (
  if not defined CI pause
  exit /b 1
)
if not defined CI pause
exit /b 0
