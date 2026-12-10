"""Prova da terminale, senza Discord.

    python -m mecha_analyst.cli          # legge il thread WBO e stampa il post settimanale
    python -m mecha_analyst.cli --pages 2
"""
import argparse
import asyncio
import logging

from . import analysis, report
from .config import config
from .storage import Storage


def main():
    ap = argparse.ArgumentParser(description="Prova di Mecha Analyst senza Discord")
    ap.add_argument("--pages", type=int, default=None, help="quante pagine del thread leggere")
    ap.add_argument("--db", default=":memory:", help="database (default: in memoria)")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.pages:
        object.__setattr__(config, "max_pages", args.pages)

    storage = Storage(args.db)
    new = asyncio.run(analysis.refresh(storage))
    snapshot = analysis.build_snapshot(storage)
    print(f"\nPost con combo letti: {new}\n")
    print(report.weekly_text(snapshot))


if __name__ == "__main__":
    main()
