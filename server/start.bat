@echo off
chcp 65001 >nul
title 开局一间毛坯房 - 服务端
cd /d %~dp0..
where node >nul 2>nul
if errorlevel 1 (
  echo 没找到 Node.js，请先到 https://nodejs.org 下载安装 LTS 版，装完再双击本文件。
  pause
  exit /b 1
)
if "%ADMIN_PASSWORD%"=="" set ADMIN_PASSWORD=admin123
if "%PORT%"=="" set PORT=8787
echo 正在启动服务端...
echo   游戏:  http://127.0.0.1:%PORT%/game
echo   后台:  http://127.0.0.1:%PORT%/admin   口令: %ADMIN_PASSWORD%
echo   手机测试: 手机连同一 Wi-Fi，浏览器打开 http://电脑局域网IP:%PORT%/game
echo   关闭: 直接关掉这个窗口（数据会自动保存）
echo.
node server\server.js
pause
