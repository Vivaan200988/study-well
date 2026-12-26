"""Isolate untrusted PDF decompression from the API worker."""

import io
import json
import resource
import sys

resource.setrlimit(resource.RLIMIT_AS, (384 * 1024**2, 384 * 1024**2))
resource.setrlimit(resource.RLIMIT_CPU, (7, 8))
from pypdf import PdfReader

try:
    reader = PdfReader(io.BytesIO(sys.stdin.buffer.read(24 * 1024**2 + 1)), strict=False)
    if reader.is_encrypted:
        raise ValueError("Unlock this PDF and upload it again.")
    pages = len(reader.pages)
    if not 1 <= pages <= 150:
        raise ValueError("Choose a PDF with 1 to 150 pages.")
    chunks = []
    size = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        size += len(text)
        if size > 180000:
            raise ValueError("Choose a shorter PDF, up to 180,000 characters.")
        chunks.append(text.replace("\f"," "))
    print(json.dumps({"text": "\f".join(chunks), "pages": pages, "pageMapped": True}))
except ValueError as e:
    print(json.dumps({"error": str(e)[:180]}))
except Exception:
    print(json.dumps({"error": "This PDF could not be read. Try exporting it again."}))
