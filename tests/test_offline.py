"""Test offline: pagina finta in stile MyBB con post presi dal thread WBO.

    python -m pytest tests/   oppure   python tests/test_offline.py
"""
import asyncio
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from mecha_analyst import analysis, report, scraper  # noqa: E402
from mecha_analyst.combo_parser import parse_combos  # noqa: E402
from mecha_analyst.config import config  # noqa: E402
from mecha_analyst.storage import Storage  # noqa: E402

NOW = datetime.now(config.timezone)


def _d(days):
    return (NOW - timedelta(days=days)).strftime("%m-%d-%Y, %I:%M %p")


POSTS = [
    (5, "FIRST: Aimtx22 WizardRod 1-60Hexa CobaltDragoon 5-60Elevate SilverWolf 9-60Free Ball "
        "SECOND: Kitsune Miku WizardRod 6-60Low Orb SilverWolf 3-60Free Ball PhoenixWing 9-60Rush"),
    (8, "First place: frost lord WizardRod 1-60H (First Stage &amp; Final Stage) WyvernHover 9-60J "
        "SharkScale 1-70LR (First Stage &amp; Final Stage) Second place: Ike99 GolemRock 1-60H"),
    (12, "1st Place: Lethal_Jayy Hover Wyvern 3-60H PegasusBlast W9-60LR AeroPegasus 1-60K "
         "2nd Place: Melbix WizardRod 1-60H ColbaltDragoon 5-60E"),
    (20, "1st: KingBey333 - •SharkScale 1-70LR •WizardRod 1-60H •CobaltDragoon 5-60E"),
    (45, "1st Place - Latte SharkScale 1-60R WizardRod 3-60B 2nd Place - bcpaws PhoenixWing 9-60W"),
    (50, "1st Hector DPP ImpactDrake 7-60LR PhoenixWing 1-60R CobaltDragoon 5-60E"),
]


def fake_page():
    blocks = []
    for i, (days, text) in enumerate(POSTS):
        blocks.append(
            f'<div class="post" id="post_{1000 + i}"><div class="post_head">'
            f'<span class="post_date">{_d(days)}</span></div>'
            f'<div class="post_body scaleimages" id="pid_{1000 + i}">{text}</div></div>'
        )
    pagination = '<div class="pagination"><a href="Thread-X?page=104">104</a></div>'
    return f"<html><body>{pagination}{''.join(blocks)}</body></html>"


def test_extract_and_report():
    posts = scraper._extract_posts(fake_page(), 104, NOW)
    assert len(posts) == len(POSTS)
    assert all(p.posted_at for p in posts)

    async def fake_fetch():
        return posts

    analysis.fetch_recent_posts = fake_fetch
    storage = Storage(":memory:")
    new = asyncio.run(analysis.refresh(storage))
    assert new == len(POSTS)

    snap = analysis.build_snapshot(storage, NOW)
    assert snap.events == 4                     # 4 tornei negli ultimi 30 giorni
    assert snap.combos[0].name == "Wizard Rod 1-60 Hexa"
    assert snap.rank_change("Cobalt Dragoon 5-60 Elevate", 2) == "⬇️1"  # era 1° il mese prima
    text = report.weekly_text(snap)
    assert "Top 5" in text
    print(text)


def test_parser_edge_cases():
    c = parse_combos("1st place: x EmperorBlast H3-60LR (first and second Hover Wyvern 9-60K (first stage)")
    assert [x.placement for x in c] == [1, 1]
    assert c[0].name == "Emperor Blast Heavy 3-60 Low Rush"
    assert parse_combos("Date: 12/7/24 score 3-2 at 10-30 pm") == []


if __name__ == "__main__":
    test_parser_edge_cases()
    test_extract_and_report()
    print("\nOK")
