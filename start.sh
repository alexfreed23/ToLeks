#!/bin/bash
# OHoLex tray launcher (macOS / Linux)
# Runs in background; use the tray icon to quit.

cd "$(dirname "$0")"

if ! command -v python3 &>/dev/null; then
    echo "Error: Python 3 not found. Install Python 3.9+ first."
    exit 1
fi

# Install deps if missing
if ! python3 -c "import fastapi, pystray, PIL" 2>/dev/null; then
    echo "Installing dependencies for the first time..."
    pip3 install -r requirements.txt -q
fi

# Detach from terminal — nohup + background + output to log
echo ""
echo "  OHoLex is starting in the background."
echo "  Look for the tray icon (or run './stop.sh' to quit)."
echo ""
nohup python3 tray.py > /dev/null 2>&1 &
disown
echo "  PID: $!"
echo "$!" > .oholex.pid
