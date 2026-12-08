"""Static server for the prototype that tells the browser never to cache,
so a plain reload always shows the latest edits (no ?v= bump needed)."""
import http.server
import sys
from functools import partial
from pathlib import Path


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        self.send_header("Expires", "0")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8093
    handler = partial(NoCache, directory=str(Path(__file__).parent))
    http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
