@echo off
setlocal
set "PIDFILE=%~dp0server\server.pid"
if not exist "%PIDFILE%" (
  echo 未找到 pid 文件，可能服务没有启动，或请使用托盘菜单退出。
  pause
  exit /b 1
)
set /p PID=<"%PIDFILE%"
powershell -NoProfile -Command "$p=Get-Process -Id %PID% -ErrorAction SilentlyContinue; if ($p) { Stop-Process -Id %PID% -Force; Write-Host '已停止服务 pid=%PID%' } else { Write-Host 'pid 文件已过期，服务可能已退出' }"
del "%PIDFILE%" >nul 2>&1
endlocal
