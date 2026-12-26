import json, re, html
from urllib.parse import urljoin, urlsplit
import httpx
from fastapi import HTTPException
from fastapi.responses import FileResponse, Response
from .store import ROOT


async def fetch_source(index):
    catalog = json.loads((ROOT / "shared/catalog.json").read_text())
    if not 0 <= index < len(catalog):
        raise HTTPException(404, "Course source not found.")
    url = catalog[index]["url"].split("#")[0]
    copies = json.loads((ROOT / "shared/syllabus-copies.json").read_text())
    if url in copies:
        return FileResponse(
            ROOT / "dist/client" / copies[url].lstrip("/"), media_type="application/pdf"
        )
    try:
        async with httpx.AsyncClient(timeout=12, follow_redirects=False) as client:
            for _ in range(3):
                async with client.stream("GET", url) as res:
                    if res.is_redirect:
                        next_url = urljoin(url, res.headers["location"])
                        if urlsplit(next_url)[:2] != urlsplit(url)[:2]:
                            break
                        url = next_url
                        continue
                    res.raise_for_status()
                    raw = bytearray()
                    async for chunk in res.aiter_bytes():
                        if len(raw) + len(chunk) > 8 * 1024**2:
                            raise ValueError()
                        raw.extend(chunk)
                    if raw.startswith(b"%PDF-"):
                        return Response(bytes(raw), media_type="application/pdf")
                    if "html" not in res.headers.get("content-type", ""):
                        break
                    page = raw.decode(res.encoding or "utf8", errors="replace")
                    main = re.search(r"<main\b[^>]*>(.*?)</main>", page, re.I | re.S)
                    page = re.sub(
                        r"<(script|style|nav|footer|header)\b[^>]*>.*?</\1>",
                        " ",
                        main[1] if main else page,
                        flags=re.I | re.S,
                    )
                    text = " ".join(
                        html.unescape(re.sub(r"<[^>]+>", " ", page)).split()
                    )[:25000]
                    if len(text) >= 80:
                        return {"text": text}
                    break
    except (ValueError, httpx.HTTPError, KeyError):
        pass
    raise HTTPException(502, "Official source is temporarily unavailable or too large.")
