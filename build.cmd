@echo off
setlocal
cd /d "%~dp0"
node build\run.cjs %1
if errorlevel 1 (
  if not defined CI pause
  exit /b 1
)
if not defined CI pause
exit /b 0
