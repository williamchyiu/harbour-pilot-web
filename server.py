#!/usr/bin/env python3
"""Local static server for 港灣領航.

Browsers refuse ES modules and fetch() from file://, so the game needs a tiny
HTTP server. This one adds the MIME types the assets need and disables caching
while you iterate, then opens the default browser.
"""

from __future__ import annotations

import argparse
import http.server
import os
import socket
import sys
import threading
import time
import webbrowser
from functools import partial

ROOT = os.path.dirname(os.path.abspath(__file__))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".glb": "model/gltf-binary",
        ".gltf": "model/gltf+json",
        ".mjs": "text/javascript",
        ".js": "text/javascript",
        ".json": "application/json",
        ".wasm": "application/wasm",
    }

    def end_headers(self) -> None:
        # Code stays fresh while editing; heavy binary assets may be cached.
        if self.path.lower().split("?")[0].endswith((".glb", ".png", ".jpg", ".jpeg", ".webp", ".mp3", ".ogg")):
            self.send_header("Cache-Control", "public, max-age=3600")
        else:
            self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        # Keep the console quiet enough to read the banner, but keep errors.
        if args and str(args[1] if len(args) > 1 else "").startswith(("4", "5")):
            super().log_message(fmt, *args)


def find_port(preferred: int) -> int:
    for port in range(preferred, preferred + 40):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    raise SystemExit("找不到可用的本機 port。")


def main() -> None:
    parser = argparse.ArgumentParser(description="港灣領航 local server")
    parser.add_argument("--port", type=int, default=8138)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    os.chdir(ROOT)
    port = find_port(args.port)
    handler = partial(Handler, directory=ROOT)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    url = f"http://127.0.0.1:{port}/"

    print("=" * 62)
    print("  港灣領航")
    print("=" * 62)
    print(f"  本機網址：{url}")
    print("  保持這個視窗開啟；按 Ctrl+C 或關閉視窗即可停止。")
    print("=" * 62)

    if not args.no_browser:
        def open_later() -> None:
            time.sleep(0.6)
            webbrowser.open(url)
        threading.Thread(target=open_later, daemon=True).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止本機伺服器。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
