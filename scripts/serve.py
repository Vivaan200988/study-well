"""Production ASGI entry point. Configure trusted proxy headers at the reverse proxy."""

import os
import sys
from pathlib import Path
import uvicorn

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
port = os.getenv("PORT", "8000")
host = os.getenv("HOST", "127.0.0.1")
for i, arg in enumerate(sys.argv[1:], 1):
    if arg in ("--host", "--hostname") and i + 1 < len(sys.argv):
        host = sys.argv[i + 1]
    if arg == "--port" and i + 1 < len(sys.argv):
        port = sys.argv[i + 1]
uvicorn.run("backend.main:app", host=host, port=int(port), access_log=False)
