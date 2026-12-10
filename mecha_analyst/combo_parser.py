"""Estrae le combo vincenti dal testo libero dei post del thread WBO.

Ogni post è scritto a mano dall'organizzatore, quindi il parser è tollerante:
- riconosce i piazzamenti (1st / First / 2nd Place / #3 ...), ignorando "First Stage";
- trova i ratchet (1-60, 9-60, 7-55 ...), anche con assist blade attaccata (Heavy9-60, W9-60);
- ricava la blade dalle parole subito prima e la bit dal testo subito dopo,
  accettando nomi completi ("Low Rush"), attaccati ("LowRush") e abbreviati ("LR").
"""
import re
from dataclasses import dataclass

from .parts import BIT_ABBR_INDEX, BIT_FULL_INDEX, BLADE_INDEX, norm


@dataclass(frozen=True)
class Combo:
    blade: str
    ratchet: str      # es. "1-60" oppure "Heavy 9-60" per le CX con assist blade
    bit: str
    placement: int    # 1, 2, 3 oppure 0 se non indicato

    @property
    def name(self) -> str:
        return f"{self.blade} {self.ratchet} {self.bit}"


PLACE_RE = re.compile(
    r"(?i)(?:#\s?([123])\b|\b(1st|2nd|3rd|first|second|third)\b)"
)
PLACE_WORDS = {"1st": 1, "first": 1, "2nd": 2, "second": 2, "3rd": 3, "third": 3}
STAGE_AFTER = re.compile(r"(?i)^\s*(?:&|and|,|/)?\s*(?:stage|stages|final|and|&|round)")

RATCHET_RE = re.compile(r"(?<![\w-])([A-Za-z]{0,8})(\d{1,2})-(\d{2})(?!\d)")

MAX_BLADE_WORDS = 3
# Assist blade (CX) scritte con una sola lettera
ASSIST_ABBR = {"H": "Heavy", "W": "Wheel", "J": "Jaggy", "A": "Assault", "S": "Slash"}
_BIT_FULL_SORTED = sorted(BIT_FULL_INDEX.items(), key=lambda kv: -len(kv[0]))
_BIT_ABBR_SORTED = sorted(BIT_ABBR_INDEX.items(), key=lambda kv: -len(kv[0]))
_CAMEL = re.compile(r"^[A-Z][a-z]+[A-Z][a-z]+$")


def _placement_events(text: str) -> list[tuple[int, int]]:
    """Posizioni nel testo dove inizia un nuovo piazzamento."""
    events = []
    for m in PLACE_RE.finditer(text):
        if m.group(1):
            place = int(m.group(1))
        else:
            word = m.group(2).lower()
            after = text[m.end(): m.end() + 20]
            window = text[max(0, m.start() - 40): m.start()]
            inside_parens = window.rfind("(") > window.rfind(")")
            # "(First Stage & Final Stage)", "(first and second)" non sono piazzamenti
            if word in ("first", "second", "third") and (STAGE_AFTER.match(after) or inside_parens):
                continue
            if word in ("1st", "2nd", "3rd") and re.match(r"(?i)^\s*(?:stage|round)", after):
                continue
            place = PLACE_WORDS[word]
        events.append((m.start(), place))
    return events


def _find_blade(before: str, assist: str) -> str | None:
    """Cerca la blade nelle ultime parole prima del ratchet."""
    # assist attaccata a una blade intera senza spazi (es. "SilverWolf9-60")
    if assist and norm(assist) in BLADE_INDEX:
        return BLADE_INDEX[norm(assist)]
    words = re.findall(r"[A-Za-z][A-Za-z']*", before[-60:])
    for n in range(min(MAX_BLADE_WORDS, len(words)), 0, -1):
        key = norm("".join(words[-n:]))
        if key in BLADE_INDEX:
            return BLADE_INDEX[key]
        # a volte la blade è seguita da una parola in più (es. assist scritta staccata)
        if n > 1:
            key2 = norm("".join(words[-n:-1]))
            if key2 in BLADE_INDEX and len(words[-1]) <= 8:
                return BLADE_INDEX[key2]
    if words and _CAMEL.match(words[-1]):
        # blade non in elenco ma scritta in CamelCase: la separiamo ("NuovaBlade" -> "Nuova Blade")
        return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", words[-1])
    return None


def _find_bit(after: str) -> str | None:
    """Riconosce la bit subito dopo il ratchet."""
    snippet = after[:24]
    compact = norm(snippet)
    for key, name in _BIT_FULL_SORTED:
        if compact.startswith(key):
            return name
    m = re.match(r"\s?([A-Z]{1,2})(?![a-z])", snippet)
    if m:
        for abbr, name in _BIT_ABBR_SORTED:
            if m.group(1) == abbr:
                return name
        return m.group(1)
    m = re.match(r"\s?([A-Z][a-z]+(?:\s[A-Z][a-z]+)?)", snippet)
    return m.group(1) if m else None


def parse_combos(text: str) -> list[Combo]:
    """Restituisce le combo trovate in un post, senza duplicati per piazzamento."""
    text = text.replace(" ", " ")
    events = _placement_events(text)
    combos: list[Combo] = []
    seen: set[tuple] = set()

    for m in RATCHET_RE.finditer(text):
        assist_raw, top, height = m.group(1), m.group(2), m.group(3)
        if int(height) not in range(50, 90) or int(top) > 9:
            continue  # date, punteggi e altri numeri, non ratchet
        before = text[: m.start()]
        blade = _find_blade(before, assist_raw)
        if blade is None:
            continue
        bit = _find_bit(text[m.end():])
        if bit is None:
            continue

        assist = ""
        if assist_raw and norm(assist_raw) not in BLADE_INDEX:
            assist = ASSIST_ABBR.get(assist_raw.upper(), assist_raw.capitalize())
        ratchet = f"{assist} {top}-{height}".strip()

        placement = 0
        for pos, place in events:
            if pos < m.start():
                placement = place
            else:
                break

        key = (blade, ratchet, bit, placement)
        if key not in seen:
            seen.add(key)
            combos.append(Combo(blade, ratchet, bit, placement))
    return combos
