"""Serve only the playable single file, never the project or its parts."""
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
html=Path(__file__).resolve().parents[1]/'src/index.html'
class SingleFile(BaseHTTPRequestHandler):
    def do_GET(self):
        if urlsplit(self.path).path not in ('/','/index.html'):return self.send_error(404)
        body=html.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type','text/html; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
ThreadingHTTPServer(('192.168.2.67',8793),SingleFile).serve_forever()
