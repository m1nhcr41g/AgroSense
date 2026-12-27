@echo off
chcp 65001 >nul
title AgroSense IoT - Backend + Mobile App
cd /d "%~dp0"

echo =====================================================
echo   AGROSENSE IOT - NHOM 11 (BACKEND AI + MOBILE APP)
echo =====================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [LOI] Khong tim thay Python trong PATH.
    echo Vui long cai Python 3.10+ va tich chon "Add Python to PATH".
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/3] Tao moi truong ao Python (.venv)...
    python -m venv .venv
)

echo [2/3] Cai dat / kiem tra thu vien Python...
".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt

echo.
echo [3/3] Khoi dong he thong tai http://localhost:8000
echo       (Mo bang dien thoai cung Wi-Fi: http://^<IP-may-tinh^>:8000)
echo       Nhan Ctrl+C de dung server.
echo.

start "" "http://localhost:8000"
".venv\Scripts\python.exe" -m uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000
pause
