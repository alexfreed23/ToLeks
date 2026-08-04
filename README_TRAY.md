# Tray Launcher – Installation

Adds a system-tray icon so OHoLex runs in the background without an open terminal.

## Files to copy into your project

Place these files next to your existing `main.py`:

- `tray.py` – the launcher
- `start.bat` – replaces the old one (Windows)
- `start.sh` – replaces the old one (macOS / Linux)
- `stop.sh` – optional, only for Linux/Mac
- `requirements.txt` – replaces the old one (adds `pystray` and `pillow`)

## First run

**Windows:** Double-click `start.bat`.
- The console appears briefly to install `pystray` + `pillow` (first run only).
- After that, only the tray icon remains — the window disappears.

**macOS / Linux:** Run `./start.sh`.
- Server detaches into the background.
- Tray icon appears (on macOS you may need to grant Accessibility permission).

## Usage

Right-click the tray icon:

| Action           | What it does                                    |
| ---------------- | ----------------------------------------------- |
| Open OHoLex      | Opens `http://localhost:8000` in your browser   |
| Restart server   | Restarts uvicorn (useful after code changes)    |
| Quit             | Stops server + hides tray icon                  |

Double-clicking the tray icon is a shortcut for "Open OHoLex".

## Autostart on Windows boot

1. `Win + R` → type `shell:startup` → Enter
2. Right-click in the folder that opens → New → Shortcut
3. Target: `C:\path\to\your\project\start.bat`
4. Reboot — OHoLex launches automatically, silently, to the tray.

## Autostart on macOS

Create `~/Library/LaunchAgents/com.oholex.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
    <key>Label</key>              <string>com.oholex</string>
    <key>ProgramArguments</key>   <array>
        <string>/absolute/path/to/start.sh</string>
    </array>
    <key>RunAtLoad</key>          <true/>
</dict>
</plist>
```

Then `launchctl load ~/Library/LaunchAgents/com.oholex.plist`.

## Troubleshooting

**Windows: no tray icon appears**
- Check `logs/tray.log` for errors.
- The icon may be hidden in the overflow menu — click the `∧` arrow near the clock.

**Linux: tray icon missing**
- pystray needs a compatible tray on Linux. On GNOME 40+, install the
  *AppIndicator* extension. On KDE/XFCE it works out of the box.

**Server won't start**
- Port 8000 already in use → change `PORT` in `tray.py` line 22.
- Check `logs/tray.log` and `logs/server.log`.
