"""Database SQLite: post letti, combo estratte e stato dei post settimanali."""
import os
import sqlite3
from datetime import datetime

from .combo_parser import Combo
from .config import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS posts (
    pid TEXT PRIMARY KEY,
    posted_at TEXT NOT NULL,
    page INTEGER
);
CREATE TABLE IF NOT EXISTS combos (
    pid TEXT NOT NULL REFERENCES posts(pid),
    blade TEXT NOT NULL,
    ratchet TEXT NOT NULL,
    bit TEXT NOT NULL,
    placement INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS combos_pid ON combos(pid);
CREATE TABLE IF NOT EXISTS state (
    key TEXT PRIMARY KEY,
    value TEXT
);
"""


class Storage:
    def __init__(self, path: str | None = None):
        path = path or config.db_path
        if path != ":memory:":
            os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self.db = sqlite3.connect(path)
        self.db.executescript(SCHEMA)

    def has_post(self, pid: str) -> bool:
        return self.db.execute("SELECT 1 FROM posts WHERE pid = ?", (pid,)).fetchone() is not None

    def save_post(self, pid: str, posted_at: datetime, page: int, combos: list[Combo]) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR IGNORE INTO posts(pid, posted_at, page) VALUES (?, ?, ?)",
                (pid, posted_at.isoformat(), page),
            )
            self.db.executemany(
                "INSERT INTO combos(pid, blade, ratchet, bit, placement) VALUES (?, ?, ?, ?, ?)",
                [(pid, c.blade, c.ratchet, c.bit, c.placement) for c in combos],
            )

    def combos_between(self, start: datetime, end: datetime) -> list[tuple[str, Combo]]:
        rows = self.db.execute(
            """SELECT p.pid, c.blade, c.ratchet, c.bit, c.placement
               FROM combos c JOIN posts p ON p.pid = c.pid
               WHERE p.posted_at >= ? AND p.posted_at < ?""",
            (start.isoformat(), end.isoformat()),
        ).fetchall()
        return [(pid, Combo(b, r, bit, pl)) for pid, b, r, bit, pl in rows]

    def get_state(self, key: str) -> str | None:
        row = self.db.execute("SELECT value FROM state WHERE key = ?", (key,)).fetchone()
        return row[0] if row else None

    def set_state(self, key: str, value: str) -> None:
        with self.db:
            self.db.execute(
                "INSERT INTO state(key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
