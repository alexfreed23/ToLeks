#!/bin/bash
# Stops OHoLex if the tray icon is not available (headless Linux, etc.)
cd "$(dirname "$0")"

if [ -f .oholex.pid ]; then
    PID=$(cat .oholex.pid)
    if kill -0 "$PID" 2>/dev/null; then
        echo "Stopping OHoLex (PID $PID)..."
        kill "$PID"
        rm .oholex.pid
        echo "Stopped."
    else
        echo "Process $PID is not running."
        rm .oholex.pid
    fi
else
    # Fallback: kill any python running tray.py
    pkill -f "tray.py" && echo "Stopped." || echo "OHoLex is not running."
fi
