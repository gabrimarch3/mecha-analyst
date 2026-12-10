/**
 * Parser dei post WBO incollati a mano in data/raw/*.txt.
 *
 * Formato file:
 *   ---
 *   tournamentId: 2026-12-06-milano-x-cup-4
 *   name: Milano X Cup #4
 *   date: 2026-12-06
 *   ranked: true
 *   stadium: Xtreme Stadium
 *   playerCount: 32
 *   sourceUrl: https://worldbeyblade.org/Thread-...
 *   ---
 *   <testo del post così com'è>
 */
import type { Build, Placement, PodiumEntry, Tournament, UnmatchedRecord } from "../schema/types";
import { comboKey } from "../lib/build";
import { Catalog, normKey } from "./catalog";

export interface ParseResult {
  tournament: Tournament | null;
  entries: PodiumEntry[];
  unmatched: UnmatchedRecord[];
}

// ---------- Metadati torneo ----------

export function parseFrontMatter(text: string): { meta: Record<string, string>; body: string } | null {
  const m = /^\uFEFF?---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^\s*([A-Za-z_]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (kv) meta[kv[1]] = kv[2];
  }
  return { meta, body: m[2] };
}

export function validateTournament(meta: Record<string, string>): { tournament: Tournament } | { error: string } {
  const id = meta.tournamentId?.trim();
  if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id)) return { error: "tournamentId mancante o non valido (solo minuscole, numeri e trattini)" };
  const date = meta.date?.trim();
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { error: `date non ISO: "${date ?? ""}"` };
  const rankedRaw = meta.ranked?.trim().toLowerCase();
  if (rankedRaw !== "true" && rankedRaw !== "false") return { error: `ranked deve essere true/false: "${meta.ranked ?? ""}"` };
  const playerCount = Number(meta.playerCount);
  if (!Number.isInteger(playerCount) || playerCount < 2) return { error: `playerCount non valido: "${meta.playerCount ?? ""}"` };
  const stadium = meta.stadium?.trim();
  if (!stadium) return { error: "stadium mancante" };
  const sourceUrl = meta.sourceUrl?.trim() ?? "";
  if (!/^https?:\/\//.test(sourceUrl)) return { error: `sourceUrl non valido: "${sourceUrl}"` };
  return {
    tournament: {
      tournamentId: id,
      name: meta.name?.trim() || id,
      date,
      ranked: rankedRaw === "true",
      stadium,
      playerCount,
      sourceUrl,
      ...(meta.format?.trim() ? { format: meta.format.trim() } : {}),
    },
  };
}

// ---------- Piazzamenti ----------

const PLACE_RE = /#\s?([1-3])(?!\d)|\b(1st|2nd|3rd|first|second|third)\b/gi;
const PLACE_WORDS: Record<string, Placement> = { "1st": 1, first: 1, "2nd": 2, second: 2, "3rd": 3, third: 3 };
const STAGE_AFTER = /^\s*(?:&|and|,|\/)?\s*(?:stage|stages|final|and|&|round|e\b)/i;

export interface PlacementMark {
  index: number;
  end: number;
  placement: Placement;
}

/** Trova i piazzamenti, ignorando "(First Stage & Final Stage)", "(first and second)" ecc. */
export function findPlacements(text: string): PlacementMark[] {
  const marks: PlacementMark[] = [];
  for (const m of text.matchAll(PLACE_RE)) {
    const index = m.index!;
    const end = index + m[0].length;
    let placement: Placement;
    if (m[1]) {
      placement = Number(m[1]) as Placement;
    } else {
      const word = m[2].toLowerCase();
      const after = text.slice(end, end + 20);
      const lineStart = text.lastIndexOf("\n", index - 1) + 1;
      const window = text.slice(Math.max(lineStart, index - 40), index);
      const insideParens = window.lastIndexOf("(") > window.lastIndexOf(")");
      const isOrdinalWord = ["first", "second", "third"].includes(word);
      if (isOrdinalWord && (insideParens || STAGE_AFTER.test(after))) continue;
      if (!isOrdinalWord && /^\s*(?:stage|round)/i.test(after)) continue;
      placement = PLACE_WORDS[word];
    }
    marks.push({ index, end, placement });
  }
  return marks;
}

// ---------- Combo ----------

const RATCHET_RE = /(?<![\w-])([A-Za-z]{0,8})(\d{1,2})-(\d{2})(?!\d)/g;
const WORD_RE = /[A-Za-z][A-Za-z'’]*/g;

interface FoundBuild {
  index: number; // posizione della prima parola della blade
  ratchetIndex: number;
  build: Build;
}
interface FoundError {
  ratchetIndex: number;
  reason: UnmatchedRecord["reason"];
  detail: string;
}

function lineAround(text: string, index: number): string {
  const start = text.lastIndexOf("\n", index) + 1;
  const endNl = text.indexOf("\n", index);
  return text.slice(start, endNl === -1 ? text.length : endNl).trim();
}

/** Ultime parole prima di una posizione, con indice di inizio. */
function wordsBefore(text: string, pos: number, limit = 4): { word: string; index: number }[] {
  const start = Math.max(0, pos - 70);
  const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
  const from = Math.max(start, lineStart);
  const chunk = text.slice(from, pos);
  const out: { word: string; index: number }[] = [];
  for (const m of chunk.matchAll(WORD_RE)) out.push({ word: m[0], index: from + m.index! });
  return out.slice(-limit);
}

type BladeHit =
  | { kind: "standard"; blade: string; generation: "BX" | "UX"; index: number }
  | { kind: "cx"; lockChip: string; mainBlade: string; assist: string | null; index: number };

function resolveBlade(catalog: Catalog, words: { word: string; index: number }[]): BladeHit | { error: FoundError["reason"]; detail: string } {
  // Proviamo prima con l'ultima parola come possibile assist blade scritta staccata ("EmperorMight Heavy 3-60").
  const attempts: { words: typeof words; assist: string | null }[] = [{ words, assist: null }];
  const last = words.at(-1);
  if (last && catalog.assistBlades.has(normKey(last.word)) && last.word.length > 1) {
    attempts.push({ words: words.slice(0, -1), assist: catalog.assistBlades.get(normKey(last.word))! });
  }
  for (const attempt of attempts) {
    const ws = attempt.words;
    for (let n = Math.min(3, ws.length); n >= 1; n--) {
      const slice = ws.slice(-n);
      const key = normKey(slice.map((w) => w.word).join(""));
      const cx = catalog.cxBlades.get(key);
      if (cx) return { kind: "cx", ...cx, assist: attempt.assist, index: slice[0].index };
      const blade = catalog.blades.get(key);
      if (blade && !attempt.assist) return { kind: "standard", blade: blade.name, generation: blade.generation, index: slice[0].index };
    }
  }
  if (!last) return { error: "unknown_blade", detail: "(nessuna blade prima del ratchet)" };
  const lk = normKey(last.word);
  if (catalog.lockChips.has(lk) || catalog.mainBlades.has(lk)) {
    return { error: "ambiguous_blade", detail: `"${last.word}" è solo una parte CX (lock chip o main blade): manca il resto` };
  }
  return { error: "unknown_blade", detail: last.word };
}

export function extractBuilds(catalog: Catalog, text: string): { found: FoundBuild[]; errors: FoundError[] } {
  const found: FoundBuild[] = [];
  const errors: FoundError[] = [];
  for (const m of text.matchAll(RATCHET_RE)) {
    const [, prefix, top, height] = m;
    if (Number(top) > 9 || Number(height) < 50 || Number(height) > 90) continue; // non è un ratchet
    const ratchetIndex = m.index!;
    const prefixStart = ratchetIndex;
    const digitsStart = ratchetIndex + prefix.length;

    let blade: BladeHit | { error: FoundError["reason"]; detail: string };
    let gluedAssist: string | null = null;

    // "SilverWolf9-60": blade attaccata al ratchet
    if (prefix.length >= 4 && catalog.blades.has(normKey(prefix))) {
      const b = catalog.blades.get(normKey(prefix))!;
      blade = { kind: "standard", blade: b.name, generation: b.generation, index: prefixStart };
    } else {
      blade = resolveBlade(catalog, wordsBefore(text, prefixStart));
      if (prefix) gluedAssist = prefix;
    }
    if ("error" in blade) {
      errors.push({ ratchetIndex, reason: blade.error, detail: blade.detail });
      continue;
    }

    const ratchet = catalog.resolveRatchet(top, height);
    if (!ratchet.ok) {
      errors.push({ ratchetIndex, reason: ratchet.reason, detail: ratchet.detail });
      continue;
    }
    const after = text.slice(digitsStart + top.length + 1 + height.length);
    const bit = catalog.resolveBitAfter(after);
    if (!bit.ok) {
      errors.push({ ratchetIndex, reason: bit.reason, detail: bit.detail });
      continue;
    }

    if (blade.kind === "cx") {
      let assist = blade.assist;
      if (gluedAssist) {
        const a = catalog.resolveAssist(gluedAssist);
        if (!a.ok) {
          errors.push({ ratchetIndex, reason: "unknown_assist", detail: gluedAssist });
          continue;
        }
        assist = a.value;
      }
      found.push({
        index: blade.index,
        ratchetIndex,
        build: { kind: "cx", generation: "CX", lockChip: blade.lockChip, mainBlade: blade.mainBlade, assistBlade: assist, ratchet: ratchet.value, bit: bit.value.bit },
      });
    } else {
      if (gluedAssist) {
        errors.push({ ratchetIndex, reason: "unknown_assist", detail: `"${gluedAssist}" attaccato al ratchet di una blade ${blade.generation} (${blade.blade})` });
        continue;
      }
      found.push({
        index: blade.index,
        ratchetIndex,
        build: { kind: "standard", generation: blade.generation, blade: blade.blade, ratchet: ratchet.value, bit: bit.value.bit },
      });
    }
  }
  return { found, errors };
}

function cleanPlayer(raw: string): string | null {
  // Se prima della prima combo valida c'è una combo scartata, il nome finisce lì (togliamo anche la sua blade).
  const r = /[A-Za-z]{0,8}\d{1,2}-\d{2}/.exec(raw);
  if (r) raw = raw.slice(0, r.index).replace(/\S+\s*$/, "");
  const s = raw
    .replace(/^\s*(?:place|posto|classificat[oa])\b/i, "")
    .replace(/^[\s:\-–—•.,)]+/, "")
    .replace(/[\s:\-–—•.,(@]+$/, "")
    .replace(/^@/, "")
    .trim();
  if (!s || s.length > 40) return null;
  return s;
}

/** Parser di un intero file .txt (metadati + corpo). */
export function parsePost(catalog: Catalog, text: string, source: string): ParseResult {
  const fm = parseFrontMatter(text);
  if (!fm) {
    return { tournament: null, entries: [], unmatched: [{ tournamentId: null, entryId: null, raw: text.split("\n")[0] ?? "", reason: "invalid_tournament", detail: "manca il blocco --- metadati --- in testa al file", source }] };
  }
  const v = validateTournament(fm.meta);
  if ("error" in v) {
    return { tournament: null, entries: [], unmatched: [{ tournamentId: fm.meta.tournamentId ?? null, entryId: null, raw: JSON.stringify(fm.meta), reason: "invalid_tournament", detail: v.error, source }] };
  }
  return parseBody(catalog, v.tournament, fm.body, source);
}

/** Estrae entry e scarti dal testo di un post, dato il torneo a cui appartiene. */
export function parseBody(catalog: Catalog, t: Tournament, body: string, source: string): ParseResult {
  const marks = findPlacements(body);
  const { found, errors } = extractBuilds(catalog, body);
  const unmatched: UnmatchedRecord[] = [];

  const markFor = (pos: number): number => {
    let idx = -1;
    for (let i = 0; i < marks.length; i++) if (marks[i].index < pos) idx = i;
    return idx;
  };

  const occurrences: Record<number, number> = { 1: 0, 2: 0, 3: 0 };
  const entryIds = marks.map((mk) => {
    occurrences[mk.placement]++;
    return `${t.tournamentId}#p${mk.placement}-${occurrences[mk.placement]}`;
  });

  const byMark = new Map<number, FoundBuild[]>();
  for (const f of found) {
    const mi = markFor(f.index);
    if (mi < 0) {
      unmatched.push({ tournamentId: t.tournamentId, entryId: null, raw: lineAround(body, f.ratchetIndex), reason: "no_placement", detail: "combo prima di qualsiasi piazzamento (1st/2nd/3rd)", source });
      continue;
    }
    if (!byMark.has(mi)) byMark.set(mi, []);
    byMark.get(mi)!.push(f);
  }
  for (const e of errors) {
    const mi = markFor(e.ratchetIndex);
    unmatched.push({ tournamentId: t.tournamentId, entryId: mi >= 0 ? entryIds[mi] : null, raw: lineAround(body, e.ratchetIndex), reason: e.reason, detail: e.detail, source });
  }

  const entries: PodiumEntry[] = [];
  marks.forEach((mk, i) => {
    const list = byMark.get(i) ?? [];
    if (!list.length) return;
    const seen = new Set<string>();
    const combos: Build[] = [];
    for (const f of list) {
      const key = comboKey(f.build);
      if (!seen.has(key)) {
        seen.add(key);
        combos.push(f.build);
      }
    }
    entries.push({ tournamentId: t.tournamentId, entryId: entryIds[i], placement: mk.placement, player: cleanPlayer(body.slice(mk.end, list[0].index)), combos });
  });

  return { tournament: t, entries, unmatched };
}
