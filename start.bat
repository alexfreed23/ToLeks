@echo off
title OHoLex - by Oleksii Horbachevskyi
chcp 65001 >nul
echo ============================================
echo   OHoLex - Tasks ^& Notes
echo   by Oleksii Horbachevskyi
echo ============================================
cd /d "%~dp0"

python -c "import fastapi" 2>nul
if errorlevel 1 (
    echo Installing dependencies...
    pip install -r requirements.txt -q
)

echo.
echo  Server running at:  http://localhost:8000
echo  Press Ctrl+C to stop.
echo.
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --log-level warning
pause
