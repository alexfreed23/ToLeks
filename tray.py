# -*- coding: utf-8 -*-
"""
OHoLex Tray Launcher
────────────────────
Runs the OHoLex server in the background and provides a system-tray icon
for control.  No console window when launched via `pythonw tray.py`.

Right-click the tray icon to:
  • Open in browser
  • Restart server
  • Quit

Requires:  pystray, pillow (installed automatically by start.bat/start.sh)
"""

import os
import sys
import threading
import time
import webbrowser
import logging
from pathlib import Path

from PIL import Image, ImageDraw
import pystray
import uvicorn

# ── Paths ────────────────────────────────────────────────────────────────
BASE_DIR = Path(__file__).parent.resolve()
os.chdir(BASE_DIR)                              # so relative paths work
sys.path.insert(0, str(BASE_DIR))               # so we can import main.py

HOST = "127.0.0.1"
PORT = 8000
URL  = f"http://{HOST}:{PORT}"

# ── Logging ──────────────────────────────────────────────────────────────
LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s %(message)s",
    handlers=[logging.FileHandler(LOG_DIR / "tray.log", encoding="utf-8")],
)
log = logging.getLogger("tray")

# ── Server ───────────────────────────────────────────────────────────────
_server: uvicorn.Server | None = None
_server_thread: threading.Thread | None = None


def _run_server() -> None:
    """Blocking server run inside a worker thread."""
    global _server
    from main import app  # imported lazily so DB/log init happens here

    config = uvicorn.Config(
        app,
        host=HOST,
        port=PORT,
        log_level="warning",
        access_log=False,
        # Prevent uvicorn from stealing the Ctrl+C handler
        # (we manage lifecycle from the tray thread)
        use_colors=False,
    )
    _server = uvicorn.Server(config)

    # Uvicorn installs signal handlers by default; disable that so the
    # tray-icon thread (main thread) can own signals.
    _server.install_signal_handlers = lambda: None  # type: ignore[method-assign]

    try:
        _server.run()
    except Exception as e:
        log.exception("Server crashed: %s", e)


def start_server() -> None:
    """Spawn the server thread and wait until it's accepting connections."""
    global _server_thread
    log.info("Starting server on %s", URL)
    _server_thread = threading.Thread(target=_run_server, daemon=True, name="uvicorn")
    _server_thread.start()

    # Wait until port is ready (or timeout)
    import socket
    for _ in range(50):                             # ~5 seconds max
        try:
            with socket.create_connection((HOST, PORT), timeout=0.2):
                log.info("Server ready.")
                return
        except (ConnectionRefusedError, OSError):
            time.sleep(0.1)
    log.warning("Server did not become ready within timeout.")


def stop_server() -> None:
    """Ask uvicorn to shut down cleanly."""
    global _server
    if _server is not None:
        log.info("Stopping server…")
        _server.should_exit = True
        if _server_thread is not None:
            _server_thread.join(timeout=5)
        _server = None


# ── Tray Icon ────────────────────────────────────────────────────────────
def make_icon_image() -> Image.Image:
    """Draws the OHoLex icon: purple rounded square with a white check."""
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Purple → pink gradient background (approximated with rounded rect)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=14,
                        fill=(124, 106, 247, 255))

    # Checkmark
    d.line([(18, 34), (28, 44), (48, 22)], fill="white", width=6, joint="curve")
    return img


def _on_open(icon: pystray.Icon, item: pystray.MenuItem) -> None:
    webbrowser.open(URL)


def _on_restart(icon: pystray.Icon, item: pystray.MenuItem) -> None:
    stop_server()
    start_server()


def _on_quit(icon: pystray.Icon, item: pystray.MenuItem) -> None:
    log.info("Quit requested from tray.")
    stop_server()
    icon.stop()


def main() -> None:
    log.info("=" * 44)
    log.info("OHoLex tray launcher starting.")
    log.info("=" * 44)

    start_server()

    # Open browser once at startup
    try:
        webbrowser.open(URL)
    except Exception:
        pass

    icon = pystray.Icon(
        "oholex",
        icon=make_icon_image(),
        title="OHoLex – Tasks & Notes",
        menu=pystray.Menu(
            pystray.MenuItem("Open OHoLex", _on_open, default=True),
            pystray.MenuItem("Restart server", _on_restart),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit", _on_quit),
        ),
    )
    icon.run()   # blocks the main thread until _on_quit stops the icon
    log.info("Tray launcher exited.")


if __name__ == "__main__":
    main()
