"""Legge le ultime pagine del thread WBO "Winning Combinations at WBO Organized Events - Beyblade X".

Il forum WBO usa MyBB: ogni pagina contiene vari post con data e corpo del messaggio.
Lo scraper è volutamente "gentile": poche pagine a settimana, una pausa tra le richieste
e uno user-agent che dice chi siamo.
"""
import asyncio
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta

import aiohttp
from bs4 import BeautifulSoup
from dateutil import parser as dateparser

from .config import config

log = logging.getLogger(__name__)


@dataclass
class Post:
    pid: str
    posted_at: datetime | None
    text: str
    page: int


def _parse_date(raw: str, now: datetime) -> datetime | None:
    raw = " ".join(raw.split())
    if not raw:
        return None
    low = raw.lower()
    if low.startswith(("today", "oggi")):
        return now
    if low.startswith(("yesterday", "ieri")):
        return now - timedelta(days=1)
    m = re.match(r"(\d+)\s+(minute|hour|day|week)s?\s+ago", low)
    if m:
        n, unit = int(m.group(1)), m.group(2)
        return now - timedelta(**{f"{unit}s": n})
    try:
        return dateparser.parse(raw, fuzzy=True).replace(tzinfo=now.tzinfo)
    except (ValueError, OverflowError):
        return None


def _extract_posts(html: str, page: int, now: datetime) -> list[Post]:
    soup = BeautifulSoup(html, "html.parser")
    posts: list[Post] = []
    bodies = soup.select("div.post_body") or soup.select("[id^=pid_]")
    for body in bodies:
        pid = (body.get("id") or "").replace("pid_", "")
        container = body.find_parent(class_=re.compile(r"\bpost\b")) or body.parent
        date_el = container.select_one(".post_date") if container else None
        posted_at = None
        if date_el:
            titled = date_el.select_one("[title]")
            candidates = [titled.get("title")] if titled else []
            candidates.append(date_el.get_text(" "))
            for c in candidates:
                posted_at = _parse_date(c or "", now)
                if posted_at:
                    break
        for quote in body.select("blockquote"):
            quote.decompose()  # le citazioni ripeterebbero combo di altri post
        text = body.get_text("\n")
        if pid:
            posts.append(Post(pid=pid, posted_at=posted_at, text=text, page=page))
    return posts


def _last_page(html: str) -> int:
    pages = [int(n) for n in re.findall(r"[?&]page=(\d+)", html)]
    return max(pages) if pages else 1


async def fetch_recent_posts(max_pages: int | None = None) -> list[Post]:
    max_pages = max_pages or config.max_pages
    now = datetime.now(config.timezone)
    headers = {"User-Agent": config.user_agent, "Accept-Language": "en-US,en;q=0.8"}
    timeout = aiohttp.ClientTimeout(total=40)
    async with aiohttp.ClientSession(headers=headers, timeout=timeout) as session:
        async with session.get(config.thread_url) as resp:
            resp.raise_for_status()
            first_html = await resp.text()
        last = _last_page(first_html)
        log.info("Thread WBO: ultima pagina %s", last)

        posts: list[Post] = []
        oldest_wanted = now - timedelta(days=config.window_days * 2 + 7)
        for page in range(last, max(0, last - max_pages), -1):
            await asyncio.sleep(config.request_delay)
            url = f"{config.thread_url}?page={page}"
            async with session.get(url) as resp:
                if resp.status != 200:
                    log.warning("Pagina %s: HTTP %s", page, resp.status)
                    continue
                html = await resp.text()
            page_posts = _extract_posts(html, page, now)
            posts.extend(page_posts)
            dated = [p.posted_at for p in page_posts if p.posted_at]
            if dated and max(dated) < oldest_wanted:
                break  # pagine più vecchie non servono
        log.info("Letti %s post da %s pagine", len(posts), last - page + 1)
        return posts
