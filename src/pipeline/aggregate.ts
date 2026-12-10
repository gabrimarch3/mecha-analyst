/** Aggregazione per finestre mobili, filtri, combo esatte e singole parti. */
import { comboKey, comboLabel, partsOf } from "../lib/build";
import {
  PART_TYPES,
  viewKey,
  type AggregateView,
  type Aggregates,
  type Build,
  type ComboRow,
  type Dataset,
  type Generation,
  type PartRow,
  type PartType,
  type PodiumEntry,
  type Range,
  type Tournament,
  SCHEMA_VERSION,
} from "../schema/types";
import { PLACEMENT_WEIGHTS, SCORING_FORMULA, presenceScore, round2 } from "./scoring";

export const WINDOWS = [30, 60, 90];
export const MIN_PLAYER_OPTIONS = [0, 16, 32, 64];

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Finestra di N giorni che termina in asOf (inclusa) e quella precedente di pari durata. */
export function windowRanges(asOf: string, days: number): { current: Range; previous: Range } {
  return {
    current: { from: addDays(asOf, -(days - 1)), to: asOf },
    previous: { from: addDays(asOf, -(2 * days - 1)), to: addDays(asOf, -days) },
  };
}

export interface Filters {
  rankedOnly: boolean;
  stadium: string; // "all" o nome
  minPlayers: number;
}

const inRange = (date: string, r: Range) => date >= r.from && date <= r.to;

function selectEntries(ds: Dataset, tmap: Map<string, Tournament>, range: Range, f: Filters): { entries: PodiumEntry[]; tournaments: Set<string> } {
  const tournaments = new Set<string>();
  for (const t of ds.tournaments) {
    if (!inRange(t.date, range)) continue;
    if (f.rankedOnly && !t.ranked) continue;
    if (f.stadium !== "all" && t.stadium !== f.stadium) continue;
    if (t.playerCount < f.minPlayers) continue;
    tournaments.add(t.tournamentId);
  }
  return { entries: ds.entries.filter((e) => tournaments.has(e.tournamentId)), tournaments };
}

interface Acc {
  presences: number;
  score: number;
  wins: number;
  tournaments: Set<string>;
}
const newAcc = (): Acc => ({ presences: 0, score: 0, wins: 0, tournaments: new Set() });

/**
 * Conta UNA presenza per entry: se lo stesso giocatore ha la stessa combo/parte
 * due volte nel deck (o in due fasi), vale comunque 1.
 */
function accumulate(entries: PodiumEntry[], tmap: Map<string, Tournament>) {
  const combos = new Map<string, Acc>();
  const comboBuilds = new Map<string, Build>();
  const parts = new Map<string, Acc>(); // chiave: partType|name
  for (const e of entries) {
    const t = tmap.get(e.tournamentId)!;
    const s = presenceScore(e.placement, t.playerCount);
    const seenCombos = new Set<string>();
    const seenParts = new Set<string>();
    for (const b of e.combos) {
      const ck = comboKey(b);
      if (!seenCombos.has(ck)) {
        seenCombos.add(ck);
        comboBuilds.set(ck, b);
        const a = combos.get(ck) ?? newAcc();
        a.presences++;
        a.score += s;
        a.wins += e.placement === 1 ? 1 : 0;
        a.tournaments.add(e.tournamentId);
        combos.set(ck, a);
      }
      for (const p of partsOf(b)) {
        const pk = `${p.partType}|${p.name}`;
        if (seenParts.has(pk)) continue;
        seenParts.add(pk);
        const a = parts.get(pk) ?? newAcc();
        a.presences++;
        a.score += s;
        a.wins += e.placement === 1 ? 1 : 0;
        a.tournaments.add(e.tournamentId);
        parts.set(pk, a);
      }
    }
  }
  return { combos, comboBuilds, parts };
}

function sourcesOf(ids: Set<string>, tmap: Map<string, Tournament>): string[] {
  return [...ids].sort((a, b) => tmap.get(b)!.date.localeCompare(tmap.get(a)!.date) || a.localeCompare(b)).slice(0, 5);
}

function stats(cur: Acc, prev: Acc | undefined, totalEntries: number, tmap: Map<string, Tournament>) {
  const prevPresences = prev?.presences ?? 0;
  const prevScore = round2(prev?.score ?? 0);
  const score = round2(cur.score);
  return {
    presences: cur.presences,
    tournaments: cur.tournaments.size,
    share: totalEntries ? round2((cur.presences / totalEntries) * 100) / 100 : 0,
    score,
    prevPresences,
    prevScore,
    deltaPresences: cur.presences - prevPresences,
    deltaScore: round2(score - prevScore),
    isNew: prevPresences === 0,
    sources: sourcesOf(cur.tournaments, tmap),
  };
}

const byScore = <T extends { score: number; presences: number }>(label: (x: T) => string) => (a: T, b: T) =>
  b.score - a.score || b.presences - a.presences || label(a).localeCompare(label(b));

export function buildView(ds: Dataset, days: number, f: Filters, bladeGen: Map<string, Generation>): AggregateView {
  const tmap = new Map(ds.tournaments.map((t) => [t.tournamentId, t]));
  const { current, previous } = windowRanges(ds.asOf, days);
  const cur = selectEntries(ds, tmap, current, f);
  const prv = selectEntries(ds, tmap, previous, f);
  const a = accumulate(cur.entries, tmap);
  const p = accumulate(prv.entries, tmap);

  const combos: ComboRow[] = [...a.combos.entries()]
    .map(([key, acc]) => {
      const build = a.comboBuilds.get(key)!;
      return { comboKey: key, label: comboLabel(build), generation: build.generation, build, wins: acc.wins, ...stats(acc, p.combos.get(key), cur.entries.length, tmap) };
    })
    .sort(byScore((r) => r.label));

  const parts = Object.fromEntries(PART_TYPES.map((pt) => [pt, [] as PartRow[]])) as Record<PartType, PartRow[]>;
  for (const [key, acc] of a.parts) {
    const [partType, name] = key.split("|") as [PartType, string];
    const generation: Generation | null = partType === "blade" ? bladeGen.get(name) ?? null : ["lockChip", "mainBlade", "assistBlade"].includes(partType) ? "CX" : null;
    parts[partType].push({ partType, name, generation, ...stats(acc, p.parts.get(key), cur.entries.length, tmap) });
  }
  for (const pt of PART_TYPES) parts[pt].sort(byScore((r) => r.name));

  return {
    key: viewKey(days, f.rankedOnly, f.stadium, f.minPlayers),
    window: days,
    rankedOnly: f.rankedOnly,
    stadium: f.stadium,
    minPlayers: f.minPlayers,
    range: current,
    previousRange: previous,
    totals: { tournaments: cur.tournaments.size, entries: cur.entries.length, previousEntries: prv.entries.length },
    combos,
    parts,
  };
}

/** Pre-calcola tutte le combinazioni di filtri: il frontend non aggrega nulla. */
export function buildAggregates(ds: Dataset, bladeGen: Map<string, Generation>, demo: boolean): Aggregates {
  const stadiums = [...new Set(ds.tournaments.map((t) => t.stadium))].sort();
  const views: Record<string, AggregateView> = {};
  for (const w of WINDOWS)
    for (const rankedOnly of [false, true])
      for (const stadium of ["all", ...stadiums])
        for (const minPlayers of MIN_PLAYER_OPTIONS) {
          const v = buildView(ds, w, { rankedOnly, stadium, minPlayers }, bladeGen);
          views[v.key] = v;
        }
  return {
    schemaVersion: SCHEMA_VERSION,
    wboUsage: null,
    asOf: ds.asOf,
    demo,
    scoring: { placementWeights: PLACEMENT_WEIGHTS, formula: SCORING_FORMULA },
    windows: WINDOWS,
    stadiums,
    minPlayerOptions: MIN_PLAYER_OPTIONS,
    tournaments: Object.fromEntries(
      ds.tournaments.map((t) => [t.tournamentId, { name: t.name, date: t.date, sourceUrl: t.sourceUrl, playerCount: t.playerCount, ranked: t.ranked, stadium: t.stadium }]),
    ),
    views,
  };
}
