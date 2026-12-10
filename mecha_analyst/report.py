"""Testi ed embed che Mecha Analyst pubblica su Discord."""
import random

import discord

from .analysis import Entry, MetaSnapshot
from .config import config

COLOR = 0xE67E22
MIN_EVENTS = 3  # sotto questa soglia i dati sono troppo pochi per parlare di "meta"

QUESTIONS = [
    "E voi cosa state usando nel vostro deck? 👇",
    "Qualcuno ha già provato la combo nuova in classifica? Com'è andata?",
    "Secondo voi quale combo è sottovalutata in questo momento?",
    "Se doveste costruire un deck da 3 con questa top 5, quale scegliereste?",
    "C'è una combo che vi ha sorpreso in battaglia questa settimana?",
]


def _combo_line(rank: int, e: Entry, snap: MetaSnapshot | None) -> str:
    change = f" {snap.rank_change(e.name, rank)}" if snap else ""
    wins = f" · {e.wins} 🥇" if e.wins else ""
    podi = "podio" if e.podiums == 1 else "podi"
    return f"**{rank}.** {e.name} — {e.points} pt · {e.podiums} {podi}{wins}{change}"


def _footer(snap: MetaSnapshot) -> str:
    return (
        f"Ultimi {config.window_days} giorni · {snap.events} tornei analizzati · "
        "Fonte: WBO Winning Combinations (Beyblade X). Dati non ufficiali."
    )


def weekly_embed(snap: MetaSnapshot) -> discord.Embed:
    date = snap.end.strftime("%d/%m/%Y")
    if snap.events < MIN_EVENTS:
        return discord.Embed(
            title=f"🌀 Il meta della settimana · {date}",
            description=(
                "Questa settimana sono arrivati pochi risultati nuovi dai tornei WBO, "
                "quindi niente classifica: sarebbe più rumore che segnale.\n\n"
                "Ne approfittiamo per chiederlo a voi: **qual è la combo che vi sta dando più "
                "soddisfazioni in questo periodo?** 👇"
            ),
            color=COLOR,
        ).set_footer(text=_footer(snap))

    top = snap.combos[:5]
    risers = [e for i, e in enumerate(snap.combos[:10], 1) if snap.rank_change(e.name, i) == "🆕"]
    embed = discord.Embed(
        title=f"🌀 Il meta della settimana · {date}",
        description="Le combo che salgono più spesso sul podio nei tornei WBO di Beyblade X.",
        color=COLOR,
    )
    embed.add_field(
        name="🏆 Top 5 combo",
        value="\n".join(_combo_line(i, e, snap) for i, e in enumerate(top, 1)),
        inline=False,
    )
    embed.add_field(
        name="⚔️ Blade più forti",
        value="\n".join(f"{b} ({p} pt)" for b, p in snap.blades[:3]) or "—",
        inline=True,
    )
    embed.add_field(
        name="🔩 Bit più usate",
        value="\n".join(f"{b} ({p} pt)" for b, p in snap.bits[:3]) or "—",
        inline=True,
    )
    if risers:
        embed.add_field(
            name="📈 Novità in top 10",
            value=", ".join(e.name for e in risers[:4]),
            inline=False,
        )
    embed.add_field(name="💬 Parliamone", value=random.choice(QUESTIONS), inline=False)
    embed.set_footer(text=_footer(snap))
    return embed


def meta_embed(snap: MetaSnapshot, limit: int = 10) -> discord.Embed:
    if not snap.combos:
        return discord.Embed(
            title="🌀 Meta Beyblade X",
            description="Non ho ancora dati recenti. Riprova più tardi!",
            color=COLOR,
        )
    lines = [_combo_line(i, e, snap) for i, e in enumerate(snap.combos[:limit], 1)]
    return discord.Embed(
        title=f"🌀 Meta Beyblade X · top {min(limit, len(snap.combos))}",
        description="\n".join(lines),
        color=COLOR,
    ).set_footer(text=_footer(snap))


def blade_embed(blade: str, entries: list[Entry]) -> discord.Embed:
    if not entries:
        return discord.Embed(
            title=f"🔍 {blade}",
            description=f"Negli ultimi {config.window_days} giorni nessun podio WBO con questa blade.",
            color=COLOR,
        )
    lines = [_combo_line(i, e, None) for i, e in enumerate(entries[:8], 1)]
    total = sum(e.podiums for e in entries)
    return discord.Embed(
        title=f"🔍 {blade} · le configurazioni sul podio",
        description="\n".join(lines),
        color=COLOR,
    ).set_footer(text=f"{total} podi negli ultimi {config.window_days} giorni · Fonte: WBO")


def weekly_text(snap: MetaSnapshot) -> str:
    """Versione testuale (usata dal comando di prova da terminale)."""
    e = weekly_embed(snap)
    parts = [e.title or "", e.description or ""]
    for f in e.fields:
        parts += [f"\n{f.name}", f.value]
    parts.append(f"\n{e.footer.text}")
    return "\n".join(parts)
