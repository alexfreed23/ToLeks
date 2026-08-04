# OHoLex – by Oleksii Horbachevskyi

A fully local, Notion-style task and note manager. All data stays on your computer.

## Quick start

### Windows
Double-click `start.bat`

### macOS / Linux
```bash
chmod +x start.sh
./start.sh
```

Then open **http://localhost:8000** in your browser.

## Requirements

- Python 3.9+
- pip

## Features

- **Multiple collections** – tasks, notes, or mixed
- **Rich text styling** – font family, weight, size, italic, text color, background color, left-border tag
- **Light/dark theme** – toggle from the sidebar
- **Attachments** – images, PDFs, audio files, any file type
- **Audio recording** – built-in microphone capture
- **Drag & drop reordering**
- **Auto-save** – every change is persisted within 400ms
- **Optimistic UI** – never blocks waiting for the server

## Performance

- SQLite with WAL mode for concurrent reads
- Bulk attachment loading (one query for all items)
- Request deduplication on item save
- Stale-request cancellation when switching collections
- Listeners bound once at init – no accumulation

## Project structure

```
oholex/
├── main.py              FastAPI backend
├── requirements.txt
├── start.bat / start.sh
├── data/
│   └── oholex.db        SQLite database (auto-created)
├── logs/
│   └── server.log       Server logs
├── static/
│   ├── css/app.css
│   ├── js/app.js
│   └── uploads/         User attachments
└── templates/
    └── index.html
```

## Logs

Server logs are written to `logs/server.log` – useful for debugging.

## License

Personal project. Free to use and modify.
