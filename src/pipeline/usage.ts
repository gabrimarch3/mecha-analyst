/**
 * Report dagli snapshot WBO Leagues (data/raw/wbo-usage/*.json).
 * Sono totali "di sempre": il trend settimanale è la differenza tra l'ultimo snapshot e il precedente.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { UsageCombo, UsagePartType, UsageSnapshot } from "../ingest/wbo-usage-core";
import type { Generation } from "../schema/types";

export const USAGE_PART_TYPES: UsagePartType[] = ["blade", "ratchet", "bit", "lockChip", "overBlade", "assistBlade"];

export interface UsageRow {
  combo: string;
  label: string;
  generation: Generation | null;
  parts: UsageCombo["parts"];
  total: number;
  /** Nuovi utilizzi a podio rispetto allo snapshot precedente (null se non c'è un precedente). */
  delta: number | null;
  /** Quota sul totale di sempre. */
  share: number;
  /** Quota sui nuovi utilizzi della settimana. */
  deltaShare: number | null;
  events: number;
}

export interface UsagePartRow {
  partType: UsagePartType;
  name: string;
  total: number;
  delta: number | null;
  share: number;
}

export interface UsageReport {
  source: string;
  latest: { capturedOn: string; totals: UsageSnapshot["totals"] };
  previous: { capturedOn: string; totals: UsageSnapshot["totals"] } | null;
  /** Nuovi utilizzi a podio tra i due snapshot. */
  newUsages: number | null;
  snapshots: string[];
  /** Prime 150 combo per utilizzi totali. */
  combos: UsageRow[];
  /** Combo con più nuovi utilizzi (vuoto senza snapshot precedente). */
  risers: UsageRow[];
  parts: Record<UsagePartType, UsagePartRow[]>;
}

export function loadUsageSnapshots(dir: string): UsageSnapshot[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as UsageSnapshot)
    .filter((s) => Object.keys(s.filters ?? {}).length === 0);
}

export function usageLabel(c: Pick<UsageCombo, "parts" | "bladeDisplay">): string {
  const p = c.parts;
  const blade = p.lockChip ? [p.lockChip, p.blade, p.overBlade, p.assistBlade].filter(Boolean).join(" ") : c.bladeDisplay ?? p.blade ?? "?";
  return [blade, p.ratchet, p.bit].filter(Boolean).join(" ");
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;

export function buildUsageReport(all: UsageSnapshot[], asOf: string): UsageReport | null {
  const usable = all.filter((s) => s.capturedOn <= asOf).sort((a, b) => a.capturedOn.localeCompare(b.capturedOn));
  const latest = usable.at(-1);
  if (!latest) return null;
  const previous = usable.length > 1 ? usable.at(-2)! : null;
  const prevMap = new Map(previous?.combos.map((c) => [c.combo, c.usage]) ?? []);
  const newUsages = previous ? latest.totals.usages - previous.totals.usages : null;

  const rows: UsageRow[] = latest.combos.map((c) => {
    const delta = previous ? c.usage - (prevMap.get(c.combo) ?? 0) : null;
    return {
      combo: c.combo,
      label: usageLabel(c),
      generation: c.generation,
      parts: c.parts,
      total: c.usage,
      delta,
      share: round4(c.usage / latest.totals.usages),
      deltaShare: delta !== null && newUsages ? round4(delta / newUsages) : null,
      events: c.events,
    };
  });
  rows.sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));

  const risers = previous ? rows.filter((r) => (r.delta ?? 0) > 0).sort((a, b) => b.delta! - a.delta! || b.total - a.total).slice(0, 30) : [];

  const parts = Object.fromEntries(USAGE_PART_TYPES.map((t) => [t, [] as UsagePartRow[]])) as Record<UsagePartType, UsagePartRow[]>;
  for (const t of USAGE_PART_TYPES) {
    const acc = new Map<string, { total: number; delta: number }>();
    for (const r of rows) {
      const name = t === "blade" && !r.parts.lockChip ? latest.combos.find((c) => c.combo === r.combo)?.bladeDisplay ?? r.parts.blade : r.parts[t];
      if (!name) continue;
      const a = acc.get(name) ?? { total: 0, delta: 0 };
      a.total += r.total;
      a.delta += r.delta ?? 0;
      acc.set(name, a);
    }
    parts[t] = [...acc.entries()]
      .map(([name, a]) => ({ partType: t, name, total: a.total, delta: previous ? a.delta : null, share: round4(a.total / latest.totals.usages) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
      .slice(0, 30);
  }

  return {
    source: latest.source,
    latest: { capturedOn: latest.capturedOn, totals: latest.totals },
    previous: previous ? { capturedOn: previous.capturedOn, totals: previous.totals } : null,
    newUsages,
    snapshots: usable.map((s) => s.capturedOn),
    combos: rows.slice(0, 150),
    risers,
    parts,
  };
}
