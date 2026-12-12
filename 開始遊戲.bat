@echo off
chcp 65001 >nul
title 港灣領航 — 本機伺服器
cd /d "%~dp0"

set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 set "PY=python"
)

if not defined PY (
  echo.
  echo 找不到 Python 3。
  echo 請先安裝 Python 3.10 或以上，安裝時勾選「Add Python to PATH」。
  echo https://www.python.org/downloads/windows/
  echo.
  pause
  exit /b 1
)

echo.
echo 正在啟動港灣領航的本機伺服器…
echo 瀏覽器會自動開啟；若沒有，請看下方網址。
echo 關閉這個視窗或按 Ctrl+C 即可停止伺服器。
echo.

%PY% server.py
echo.
echo 本機伺服器已停止。
pause
