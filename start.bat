@echo off
:: OHoLex silent tray launcher
:: This window closes after 2 seconds; the app lives in the system tray.

cd /d "%~dp0"

:: Ensure dependencies exist (only prints if missing).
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

:: pythonw = Python without console.
:: start "" ... = fire and forget; this .bat can exit immediately.
start "" pythonw tray.py

:: Small delay so the user sees confirmation before window closes.
echo.
echo   OHoLex is now running in the system tray.
echo   Right-click the tray icon (near the clock) to quit.
echo.
timeout /t 3 /nobreak >nul
