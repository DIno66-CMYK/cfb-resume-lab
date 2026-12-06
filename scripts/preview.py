"""Serve public assets and an optional private season through an owner-only preview."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class Preview(SimpleHTTPRequestHandler):
    snapshot = None

    def do_GET(self):
        if self.snapshot is None:
            return super().do_GET()
        if self.path == "/seasons/index.json":
            content = json.dumps([{"id": "preview", "label": f"{self.snapshot['season']} season",
                                   "preview": True,
                                   "notice": "Private preview with game-by-game results and adjustable weights."}]).encode()
        elif self.path == "/seasons/preview.json":
            content = json.dumps(self.snapshot).encode()
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--snapshot", type=Path)
    args = parser.parse_args()
    if args.snapshot:
        if args.bind not in ("127.0.0.1", "localhost"):
            parser.error("a game-level snapshot requires a loopback bind")
        Preview.snapshot = json.loads(args.snapshot.read_text())
    handler = partial(Preview, directory=str(ROOT / "public"))
    ThreadingHTTPServer((args.bind, args.port), handler).serve_forever()
