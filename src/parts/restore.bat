@echo off
chcp 65001 >nul
cd /d "%~dp0"
copy /b index.part1.txt+index.part2.txt+index.part3.txt+index.part4.txt ..\index.html >nul
echo Restored: src\index.html
echo Double-click src\index.html to play. No server needed.
pause
