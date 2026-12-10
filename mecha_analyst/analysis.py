"""Aggiornamento dei dati e calcolo delle classifiche del meta."""
import logging
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from .combo_parser import Combo, parse_combos
from .config import config
from .scraper import fetch_recent_posts
from .storage import Storage

log = logging.getLogger(__name__)

# Punti per piazzamento: 1° = 3, 2° = 2, 3° = 1, non indicato = 1
POINTS = {1: 3, 2: 2, 3: 1, 0: 1}


@dataclass
class Entry:
    name: str
    points: int = 0
    podiums: int = 0
    wins: int = 0
    events: set = field(default_factory=set)


@dataclass
class MetaSnapshot:
    start: datetime
    end: datetime
    events: int
    combos: list[Entry]
    blades: list[tuple[str, int]]
    bits: list[tuple[str, int]]
    previous_ranks: dict[str, int]

    def rank_change(self, name: str, rank: int) -> str:
        prev = self.previous_ranks.get(name)
        if prev is None:
            return "🆕"
        diff = prev - rank
        if diff > 0:
            return f"⬆️{diff}"
        if diff < 0:
            return f"⬇️{-diff}"
        return "➖"


async def refresh(storage: Storage) -> int:
    """Scarica le ultime pagine del thread e salva i post nuovi. Restituisce quanti post nuovi."""
    posts = await fetch_recent_posts()
    now = datetime.now(config.timezone)
    new = 0
    for post in posts:
        if storage.has_post(post.pid):
            continue
        combos = parse_combos(post.text)
        if not combos:
            continue  # post senza combo (domande, commenti...)
        storage.save_post(post.pid, post.posted_at or now, post.page, combos)
        new += 1
    log.info("Post nuovi con combo: %s", new)
    return new


def _rank(rows: list[tuple[str, Combo]]) -> tuple[list[Entry], Counter, Counter, int]:
    entries: dict[str, Entry] = {}
    blades: Counter = Counter()
    bits: Counter = Counter()
    events = set()
    for pid, combo in rows:
        events.add(pid)
        e = entries.setdefault(combo.name, Entry(combo.name))
        pts = POINTS.get(combo.placement, 1)
        e.points += pts
        e.podiums += 1
        e.wins += combo.placement == 1
        e.events.add(pid)
        blades[combo.blade] += pts
        bits[combo.bit] += pts
    ranked = sorted(entries.values(), key=lambda e: (-e.points, -e.wins, -len(e.events), e.name))
    return ranked, blades, bits, len(events)


def build_snapshot(storage: Storage, now: datetime | None = None) -> MetaSnapshot:
    now = now or datetime.now(config.timezone)
    window = timedelta(days=config.window_days)
    current_rows = storage.combos_between(now - window, now + timedelta(days=1))
    previous_rows = storage.combos_between(now - 2 * window, now - window)

    combos, blades, bits, events = _rank(current_rows)
    prev, _, _, _ = _rank(previous_rows)
    previous_ranks = {e.name: i + 1 for i, e in enumerate(prev)}
    return MetaSnapshot(
        start=now - window,
        end=now,
        events=events,
        combos=combos,
        blades=blades.most_common(5),
        bits=bits.most_common(5),
        previous_ranks=previous_ranks,
    )


def blade_details(storage: Storage, blade: str, now: datetime | None = None) -> list[Entry]:
    now = now or datetime.now(config.timezone)
    rows = storage.combos_between(now - timedelta(days=config.window_days), now + timedelta(days=1))
    filtered = [(pid, c) for pid, c in rows if c.blade.lower() == blade.lower()]
    ranked, _, _, _ = _rank(filtered)
    return ranked
