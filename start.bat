@echo off
title OHoLex - by Oleksii Horbachevskyi
chcp 65001 >nul
cd /d "%~dp0"

python -c "import fastapi, pystray, PIL" 2>nul
if errorlevel 1 (
    echo Installing dependencies for the first time...
    pip install -r requirements.txt -q
    if errorlevel 1 (
        echo.
        echo Failed to install dependencies. Press any key to exit.
        pause >nul
        exit /b 1
    )
)

start "" pythonw tray.py

echo.
echo   OHoLex is now running in the system tray.
echo   Right-click the tray icon (near the clock) to quit.
echo.
timeout /t 3 /nobreak >nul
