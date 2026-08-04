# -*- coding: utf-8 -*-
"""
OHoLex Tray Launcher
"""
import os, sys, threading, time, webbrowser, logging
from pathlib import Path
from PIL import Image, ImageDraw
import pystray
import uvicorn

BASE_DIR = Path(__file__).parent.resolve()
os.chdir(BASE_DIR)
sys.path.insert(0, str(BASE_DIR))

HOST = "127.0.0.1"
PORT = 8000
URL  = f"http://{HOST}:{PORT}"

LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s %(message)s",
    handlers=[logging.FileHandler(LOG_DIR / "tray.log", encoding="utf-8")],
)
log = logging.getLogger("tray")

_server = None
_server_thread = None

def _run_server():
    global _server
    from main import app
    config = uvicorn.Config(app, host=HOST, port=PORT, log_level="warning",
                            access_log=False, use_colors=False)
    _server = uvicorn.Server(config)
    _server.install_signal_handlers = lambda: None
    try:
        _server.run()
    except Exception as e:
        log.exception("Server crashed: %s", e)

def start_server():
    global _server_thread
    log.info("Starting server on %s", URL)
    _server_thread = threading.Thread(target=_run_server, daemon=True, name="uvicorn")
    _server_thread.start()
    import socket
    for _ in range(50):
        try:
            with socket.create_connection((HOST, PORT), timeout=0.2):
                log.info("Server ready.")
                return
        except (ConnectionRefusedError, OSError):
            time.sleep(0.1)
    log.warning("Server did not become ready within timeout.")

def stop_server():
    global _server
    if _server is not None:
        log.info("Stopping server…")
        _server.should_exit = True
        if _server_thread is not None:
            _server_thread.join(timeout=5)
        _server = None

def make_icon_image():
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=14, fill=(124, 106, 247, 255))
    d.line([(18, 34), (28, 44), (48, 22)], fill="white", width=6, joint="curve")
    return img

def _on_open(icon, item):    webbrowser.open(URL)
def _on_restart(icon, item): stop_server(); start_server()
def _on_quit(icon, item):
    log.info("Quit requested."); stop_server(); icon.stop()

def main():
    log.info("=" * 44)
    log.info("OHoLex tray launcher starting.")
    log.info("=" * 44)
    start_server()
    try: webbrowser.open(URL)
    except Exception: pass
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
    icon.run()

if __name__ == "__main__":
    main()
