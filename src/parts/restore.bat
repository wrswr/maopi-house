@echo off
chcp 65001 >nul
cd /d "%~dp0"
PowerShell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; $root='%~dp0'; $lf=[string][char]10; $p=1..4 | ForEach-Object { [IO.File]::ReadAllText((Join-Path $root ('index.part'+$_+'.txt'))) -replace '\r\n',$lf }; [IO.File]::WriteAllText((Join-Path $root '..\index.html'),($p -join ''),[Text.UTF8Encoding]::new($false))"
if errorlevel 1 (
  echo Failed to restore index.html
  pause
  exit /b 1
)
echo Restored: src\index.html
echo Double-click src\index.html to play. No server needed.
pause
