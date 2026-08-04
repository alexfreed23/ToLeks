#!/bin/bash
echo "============================================"
echo "  OHoLex – Tasks & Notes"
echo "  by Oleksii Horbachevskyi"
echo "============================================"
cd "$(dirname "$0")"

if ! command -v python3 &>/dev/null; then
    echo "Error: Python 3 not found. Install Python 3.9+ first."
    exit 1
fi

if ! python3 -c "import fastapi" 2>/dev/null; then
    echo "Installing dependencies..."
    pip3 install -r requirements.txt -q
fi

echo ""
echo " Server running at:  http://localhost:8000"
echo " Press Ctrl+C to stop."
echo ""
python3 -m uvicorn main:app --host 0.0.0.0 --port 8000 --log-level warning
