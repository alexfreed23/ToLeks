# -*- coding: utf-8 -*-
"""
OHoLex Tray Launcher — with proper error logging.
"""
import os, sys, threading, time, webbrowser, logging, traceback, io
from pathlib import Path

BASE_DIR = Path(__file__).parent.resolve()
os.chdir(BASE_DIR)
sys.path.insert(0, str(BASE_DIR))

LOG_DIR = BASE_DIR / "logs"
LOG_DIR.mkdir(exist_ok=True)

# Set up logging FIRST, before any import can fail
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-7s %(message)s",
    handlers=[logging.FileHandler(LOG_DIR / "tray.log", encoding="utf-8")],
)
log = logging.getLogger("tray")

# Redirect stderr to log so pythonw doesn't swallow tracebacks
class _LogWriter(io.TextIOBase):
    def __init__(self, level=logging.ERROR):
        self.level = level
        self._buf = ""
    def write(self, msg):
        if not msg: return 0
        self._buf += msg
        while "\n" in self._buf:
            line, self._buf = self._buf.split("\n", 1)
            if line.strip():
                log.log(self.level, "[stderr] %s", line)
        return len(msg)
    def flush(self): pass

sys.stderr = _LogWriter(logging.ERROR)
sys.stdout = _LogWriter(logging.INFO)

# Imports that could fail
try:
    from PIL import Image, ImageDraw
    import pystray
    import uvicorn
    log.info("Imports OK: pystray, pillow, uvicorn")
except Exception:
    log.exception("Failed to import dependencies")
    raise

HOST = "127.0.0.1"
PORT = 8000
URL  = f"http://{HOST}:{PORT}"

_server = None
_server_thread = None
_server_error = None

def _run_server():
    global _server, _server_error
    try:
        log.info("Importing main.app ...")
        from main import app
        log.info("main.app imported. Building uvicorn Config ...")
        config = uvicorn.Config(
            app, host=HOST, port=PORT,
            log_level="warning", access_log=False, use_colors=False,
        )
        _server = uvicorn.Server(config)
        _server.install_signal_handlers = lambda: None
        log.info("Uvicorn Server created. Calling run() ...")
        _server.run()
        log.info("Uvicorn run() returned normally.")
    except SystemExit as e:
        log.error("Server exited via SystemExit: %s", e)
        _server_error = f"Server exited: {e}"
    except Exception as e:
        log.exception("SERVER CRASHED")
        _server_error = f"{type(e).__name__}: {e}"

def start_server():
    global _server_thread
    log.info("Starting server on %s", URL)
    _server_thread = threading.Thread(target=_run_server, daemon=True, name="uvicorn")
    _server_thread.start()
    import socket
    for i in range(300):
        if not _server_thread.is_alive():
            log.error("Server thread died. Error: %s", _server_error or "(unknown)")
            return False
        try:
            with socket.create_connection((HOST, PORT), timeout=0.2):
                log.info("Server ready after %.1fs.", i * 0.1)
                return True
        except (ConnectionRefusedError, OSError):
            time.sleep(0.1)
    log.warning("Server did not become ready within 30s.")
    return False

def stop_server():
    global _server
    if _server is not None:
        log.info("Stopping server ...")
        _server.should_exit = True
        if _server_thread is not None:
            _server_thread.join(timeout=5)
        _server = None

def make_icon_image():
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=14,
                        fill=(124, 106, 247, 255))
    d.line([(18, 34), (28, 44), (48, 22)], fill="white", width=6, joint="curve")
    return img

def _on_open(icon, item):    webbrowser.open(URL)
def _on_restart(icon, item): stop_server(); start_server()
def _on_quit(icon, item):
    log.info("Quit requested."); stop_server(); icon.stop()

def main():
    log.info("=" * 44)
    log.info("OHoLex tray launcher starting.")
    log.info("Working dir: %s", BASE_DIR)
    log.info("Python:      %s", sys.executable)
    log.info("=" * 44)
    ok = start_server()
    if not ok:
        log.error("Server failed to start. Check logs/tray.log and logs/server.log.")
    else:
        try:
            webbrowser.open(URL)
        except Exception:
            log.exception("Could not open browser")
    icon = pystray.Icon(
        "oholex",
        icon=make_icon_image(),
        title="OHoLex - Tasks & Notes",
        menu=pystray.Menu(
            pystray.MenuItem("Open OHoLex", _on_open, default=True),
            pystray.MenuItem("Restart server", _on_restart),
            pystray.Menu.SEPARATOR,
            pystray.MenuItem("Quit", _on_quit),
        ),
    )
    icon.run()
    log.info("Tray launcher exited.")

if __name__ == "__main__":
    try:
        main()
    except Exception:
        log.exception("Fatal error in main()")
        raise