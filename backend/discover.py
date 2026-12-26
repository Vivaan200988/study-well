import json, re, html, asyncio, unicodedata, ipaddress
from urllib.parse import urljoin, urlsplit, quote
import httpx
from fastapi import HTTPException
from fastapi.responses import Response
from .store import ROOT

schools = json.loads((ROOT / "shared/institutions.json").read_text())

# Common student shorthand is useful when selecting an institution (for example
# "SVV" for Somaiya Vidyavihar). These are search hints only; the returned
# record always keeps the canonical institution name and official host.
CAMPUS = json.loads((ROOT / "shared/somaiya-computer-engineering.json").read_text())
KNOWN_ALIASES = {
    "k j somaiya institute of technology": ("kjsit",),
    "veermata jijabai technological institute": ("vjti",),
    CAMPUS["institution"].lower(): tuple(name.lower() for name in CAMPUS["collegeAliases"]),
    "somaiya vidyavihar": ("svv", "somaiya", "somaiya vidyavihar university"),
    "indira gandhi national open university": ("ignou",),
    "sardar patel university": ("spu",),
    "university of mumbai": ("uom", "mu", "mumbai university"),
}


def _search_key(value):
    normalized = unicodedata.normalize("NFKC", value).lower()
    return " ".join("".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in normalized).split())


def _indexed(row):
    name, country, host = row
    key = _search_key(name)
    skip = {"and", "of", "the", "in", "at", "for", "university", "college"}
    acronym = "".join(w[0] for w in key.split() if w not in skip)
    return name, country, host, key, acronym, KNOWN_ALIASES.get(key, ())


DIRECTORY = [_indexed(row) for row in schools]


def local_search(q):
    query = _search_key(q)
    if len(query) < 2:
        return []
    terms = query.split()
    compact = "".join(terms)
    rows = []
    for i, (name, country, host, key, acronym, aliases) in enumerate(DIRECTORY):
        if key == query:
            rank = 0
        elif query in aliases or compact in aliases:
            rank = 1
        elif acronym == compact:
            rank = 2
        elif all(t in key for t in terms):
            rank = 3
        else:
            continue
        rows.append(dict(id=i, name=name, country=country, host=host, acronym=acronym, rank=rank))
    return sorted(rows, key=lambda r: (r["rank"], r["name"]))[:24]


_ror_cache = {}
_ror_entries = {}


def _ror_entry(record):
    if "education" not in record.get("types", []):
        return None
    names = record.get("names", [])
    name = next((n.get("value") for n in names if "ror_display" in n.get("types", [])), None)
    name = name or next((n.get("value") for n in names if "label" in n.get("types", [])), None)
    website = next((link.get("value") for link in record.get("links", []) if link.get("type") == "website"), "")
    try:
        parsed = urlsplit(website)
        host = parsed.hostname.lower().rstrip(".") if parsed.hostname else ""
        try:
            is_ip = bool(ipaddress.ip_address(host))
        except ValueError:
            is_ip = False
        if parsed.scheme != "https" or not host or is_ip or parsed.username or parsed.password or parsed.port or "." not in host or host.endswith((".localhost", ".local", ".internal")):
            return None
    except ValueError:
        return None
    locations = record.get("locations", [])
    details = locations[0].get("geonames_details", {}) if locations else {}
    return name, details.get("country_name", ""), host


async def search(q):
    rows = local_search(q)
    query = q.strip()[:150]
    if len(_search_key(query)) < 2 or len(rows) >= 12 or (rows and rows[0]["rank"] <= 2):
        return rows
    cache_key = "query:" + _search_key(query)
    now = asyncio.get_event_loop().time()
    cached = _ror_cache.get(cache_key)
    if cached and cached[0] > now:
        return sorted(rows + cached[1], key=lambda row: (row["rank"], row["name"]))[:24]
    try:
        async with httpx.AsyncClient(timeout=3.5, headers={"Accept": "application/json"}) as client:
            response = await client.get("https://api.ror.org/v2/organizations", params={"query": query})
            response.raise_for_status()
            payload = response.json()
        terms = _search_key(query).split()
        additions = []
        for item in payload.get("items", []):
            entry = _ror_entry(item)
            if not entry:
                continue
            name, country, host = entry
            normalized = _search_key(name)
            aliases = [_search_key(n.get("value", "")) for n in item.get("names", [])]
            if normalized == _search_key(query):
                rank = 0
            elif any(_search_key(query) == alias for alias in aliases):
                rank = 1
            elif all(term in normalized for term in terms):
                rank = 2
            else:
                continue
            if any(_search_key(row["name"]) == normalized for row in rows):
                continue
            ror_id = item.get("id", "").rstrip("/").split("/")[-1]
            if not re.fullmatch(r"[0-9a-z]{9}", ror_id):
                continue
            additions.append(dict(id="ror-" + ror_id, name=name, country=country, host=host, acronym="", rank=rank, directorySource="ROR"))
            _ror_entries["ror-" + ror_id] = entry
        additions.sort(key=lambda row: (row["rank"], row["name"]))
        additions = additions[:12]
        _ror_cache[cache_key] = (now + 600, additions)
        return sorted(rows + additions, key=lambda row: (row["rank"], row["name"]))[:24]
    except Exception:
        return rows


async def discover(index, course, period=""):
    if isinstance(index, str) and re.fullmatch(r"ror-[0-9a-z]{9}", index):
        entry = _ror_entries.get(index)
        if not entry:
            try:
                async with httpx.AsyncClient(timeout=3.5, headers={"Accept": "application/json"}) as client:
                    response = await client.get("https://api.ror.org/v2/organizations/" + index[4:])
                    response.raise_for_status()
                    record = response.json()
                if record.get("id", "").rstrip("/").split("/")[-1] == index[4:]:
                    entry = _ror_entry(record)
            except Exception:
                entry = None
        if entry:
            _ror_entries[index] = entry
    elif isinstance(index, int) and 0 <= index < len(schools):
        entry = schools[index]
    else:
        entry = None
    if entry is None or not 0 < len(course.strip()) <= 120:
        raise HTTPException(422, "Choose an institution and course.")
    if period and not re.fullmatch(r"Semester (?:[1-9]|1[0-2])|Year (?:[1-9]|1[0-9]|20)|Standard 1[12]", period):
        raise HTTPException(422, "Invalid academic period.")
    number = int(period.split()[1]) if period else 0
    roman = [
        "",
        "i",
        "ii",
        "iii",
        "iv",
        "v",
        "vi",
        "vii",
        "viii",
        "ix",
        "x",
        "xi",
        "xii",
    ][number] if number <= 12 else str(number)
    prefix = (
        r"sem(?:ester)?"
        if period.startswith("Semester")
        else "year" if period.startswith("Year") else r"(?:class|grade|std|standard|year)"
    )
    period_pattern = re.compile(rf"\b{prefix}[.\s:-]*(?:{number}|{roman})\b", re.I)
    domain = entry[2].removeprefix("www.")
    home = "https://" + entry[2] + "/"

    def allowed(url):
        u = urlsplit(url)
        return u.scheme == "https" and u.netloc in (domain, "www." + domain)

    def course_words(value):
        value = re.sub(r"\b(?:b[.\s-]*pharm(?:acy)?|bachelor of pharmacy)\b","bpharm",value.casefold())
        return re.sub(r"\bpharmacy\s*·\s*bpharm\b","bpharm",value)

    tokens = [
        w
        for w in re.findall(r"\w+", course_words(course))
        if len(w) > 1
        and w
        not in "bachelor master science degree university course standard diploma engineering the and for with".split()
    ]
    try:
        async with asyncio.timeout(14), httpx.AsyncClient(
            timeout=6, follow_redirects=False
        ) as client:

            async def read(url, cap):
                for _ in range(3):
                    if not allowed(url):
                        break
                    async with client.stream("GET", url) as r:
                        if r.is_redirect:
                            url = urljoin(url, r.headers["location"])
                            continue
                        r.raise_for_status()
                        buf = bytearray()
                        async for part in r.aiter_bytes():
                            if len(buf) + len(part) > cap:
                                raise ValueError()
                            buf.extend(part)
                        return bytes(buf), url
                raise ValueError()

            queue = [home]
            reached = False
            visited = set()
            for _ in range(8):
                if not queue:
                    break
                page = queue.pop(0)
                visited.add(page)
                try:
                    raw, url = await read(page, 900000)
                except (ValueError, KeyError, httpx.HTTPError):
                    if page == home:
                        alternate = "www." + domain if urlsplit(home).hostname == domain else domain
                        queue.insert(0, "https://" + alternate + "/")
                    elif not reached:
                        raise
                    continue
                reached = True
                links = []
                heading = re.search(r"<h1\b[^>]*>([\s\S]*?)</h1>",raw.decode("utf8","replace"),re.I)
                course_page = bool(heading and tokens and all(w in course_words(re.sub("<[^>]+>"," ",heading[1])) for w in tokens))
                page_text = raw.decode("utf8","replace")
                if (course_page and re.search(r"<table\b", page_text, re.I)
                    and re.search(r"semester\s+(?:i{1,3}|iv|v?i{0,3}|[1-8])\b", page_text, re.I)
                    and re.search(r"curricul(?:um|a)|syllabus", page_text, re.I)):
                    content = re.sub(r"<(script|style|nav|footer|header)\b[^>]*>.*?</\1>", " ", page_text, flags=re.I|re.S)
                    content = re.sub(r"</(?:p|li|h[1-6]|tr|div)>|<br\s*/?>", "\n", content, flags=re.I)
                    text = re.sub(r"[^\S\n]+", " ", html.unescape(re.sub("<[^>]+>", " ", content))).strip()[:25000]
                    if len(text) > 80:
                        return {"source":url,"text":text}
                for href, label in re.findall(
                    r"""<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>""",
                    raw.decode("utf8", "replace"),
                    re.I | re.S,
                ):
                    target = urljoin(url, html.unescape(href)).split("#")[0]
                    if not allowed(target) or target in visited:
                        continue
                    label = (
                        re.sub("<[^>]+>", " ", label)
                        + " "
                        + re.sub("[-_/]", " ", urlsplit(target).path)
                    ).casefold()
                    if not re.search(
                        "academ|syllab|curricul|course|program|department|facult|catalog|module",
                        label,
                    ) and not any(t in label for t in tokens):
                        continue
                    label = course_words(label)
                    hits = sum(t in label for t in tokens)
                    syll = bool(
                        re.search(
                            "syllab|curricul|course outline|course description|module descriptor",
                            label,
                        )
                    )
                    links.append(
                        (
                            hits * 5 + 2 * syll,
                            ((hits and hits == len(tokens)) or course_page)
                            and syll
                            and (not period or bool(period_pattern.search(label))),
                            target,
                        )
                    )
                links.sort(reverse=True)
                for _, _, target in [item for item in links if item[1]][:4]:
                    try:
                        buf, source = await read(target, 8 * 1024**2)
                    except (ValueError, KeyError, httpx.HTTPError):
                        continue
                    if buf.startswith(b"%PDF-"):
                        return Response(
                            buf,
                            media_type="application/pdf",
                            headers={
                                "X-Studywell-Source": quote(source, safe=":/?&=%")
                            },
                        )
                    content = re.sub(
                        r"<(script|style|nav|footer|header)\b[^>]*>.*?</\1>",
                        " ",
                        buf.decode("utf8", "replace"),
                        flags=re.I | re.S,
                    )
                    content = re.sub(r"</(?:p|li|h[1-6]|tr|div)>|<br\s*/?>","\n",content,flags=re.I)
                    text = re.sub(r"[^\S\n]+"," ",html.unescape(re.sub("<[^>]+>"," ",content))).strip()[:25000]
                    if len(text) > 80:
                        return {"source": source, "text": text}
                queue.extend(
                    [
                        u
                        for _, _, u in links
                        if u not in queue and not u.endswith(".pdf")
                    ][:4]
                )
    except (ValueError, KeyError, httpx.HTTPError, TimeoutError):
        raise HTTPException(
            502,
            "The institution website could not be reached. Try again later or open its official website.",
        )
    raise HTTPException(
        404,
        "No matching syllabus could be retrieved from the official website. Upload your syllabus or use the official source link.",
    )
