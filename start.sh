#!/bin/bash
cd "$(dirname "$0")"

if ! command -v python3 &>/dev/null; then
    echo "Error: Python 3 not found. Install Python 3.9+ first."
    exit 1
fi

if ! python3 -c "import fastapi, pystray, PIL" 2>/dev/null; then
    echo "Installing dependencies for the first time..."
    pip3 install -r requirements.txt -q
fi

echo ""
echo "  OHoLex is starting in the background."
echo "  Look for the tray icon."
echo ""
nohup python3 tray.py > /dev/null 2>&1 &
disown
echo "$!" > .oholex.pid
