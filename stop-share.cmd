@echo off
cd /d "%~dp0"

if exist ".cache\cloudflared.pid" (
  for /f %%p in (.cache\cloudflared.pid) do taskkill /PID %%p /T /F >nul 2>&1
  del ".cache\cloudflared.pid" >nul 2>&1
)

if exist ".cache\share-server.pid" (
  for /f %%p in (.cache\share-server.pid) do taskkill /PID %%p /T /F >nul 2>&1
  del ".cache\share-server.pid" >nul 2>&1
)

echo Share stopped. Port 3000 is free again.
timeout /t 2 >nul
