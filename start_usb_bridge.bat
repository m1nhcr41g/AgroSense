@echo off
chcp 65001 >nul
title AgroSense IoT - USB Serial Bridge
cd /d "%~dp0"

echo =====================================================
echo   AGROSENSE IOT - CAU NOI USB SERIAL SANG BACKEND
echo =====================================================
echo.

set /p COM_PORT="Nhap cong COM cua ESP32 (mac dinh COM3): "
if "%COM_PORT%"=="" set COM_PORT=COM3

echo.
echo Chon dich gui du lieu:
echo   [1] Cloud Render 24/7 (https://agrosense-nhom11.onrender.com/api/telemetry)
echo   [2] Local tren may tinh (http://127.0.0.1:8000/api/telemetry)
set /p BACKEND_URL="Nhap 1, 2 hoac dan URL (Enter = 1 - Cloud Render): "
if "%BACKEND_URL%"=="" set BACKEND_URL=https://agrosense-nhom11.onrender.com/api/telemetry
if "%BACKEND_URL%"=="1" set BACKEND_URL=https://agrosense-nhom11.onrender.com/api/telemetry
if "%BACKEND_URL%"=="2" set BACKEND_URL=http://127.0.0.1:8000/api/telemetry

set "PY_EXE=python"
if exist ".venv\Scripts\python.exe" set "PY_EXE=.venv\Scripts\python.exe"

"%PY_EXE%" -c "import serial" >nul 2>nul
if errorlevel 1 (
    echo.
    echo Dang cai dat thu vien pyserial...
    "%PY_EXE%" -m pip install pyserial
)

echo.
echo Dang doc %COM_PORT% @ 115200 sang %BACKEND_URL%
echo (Dong Serial Monitor trong Arduino IDE truoc neu chua dong!)
echo.
"%PY_EXE%" backend\serial_bridge.py %COM_PORT% "%BACKEND_URL%"
pause
