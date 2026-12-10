/** Legge tutti i file di una cartella raw e produce tornei, entry e scarti. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PodiumEntry, Tournament, UnmatchedRecord } from "../schema/types";
import { Catalog } from "./catalog";
import { parseCsv } from "./parse-csv";
import { parsePost } from "./parse-post";

export interface IngestResult {
  rawFiles: string[];
  tournaments: Tournament[];
  entries: PodiumEntry[];
  unmatched: UnmatchedRecord[];
}

export function listRawFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.(txt|md|csv)$/i.test(f) && !f.startsWith("_") && f.toLowerCase() !== "readme.md")
    .sort();
}

export function ingestDir(catalog: Catalog, dir: string): IngestResult {
  const rawFiles = listRawFiles(dir);
  const tournaments = new Map<string, Tournament>();
  const entries: PodiumEntry[] = [];
  const unmatched: UnmatchedRecord[] = [];

  for (const file of rawFiles) {
    const text = readFileSync(join(dir, file), "utf8");
    const parsed = file.toLowerCase().endsWith(".csv")
      ? parseCsv(catalog, text, file)
      : (() => {
          const r = parsePost(catalog, text, file);
          return { tournaments: r.tournament ? [r.tournament] : [], entries: r.entries, unmatched: r.unmatched };
        })();

    unmatched.push(...parsed.unmatched);
    for (const t of parsed.tournaments) {
      if (tournaments.has(t.tournamentId)) {
        unmatched.push({ tournamentId: t.tournamentId, entryId: null, raw: file, reason: "duplicate_tournament", detail: `tournamentId già presente in un altro file: ignorato in ${file}`, source: file });
        continue;
      }
      tournaments.set(t.tournamentId, t);
      entries.push(...parsed.entries.filter((e) => e.tournamentId === t.tournamentId));
    }
  }

  const dateOf = (id: string) => tournaments.get(id)?.date ?? "";
  const sortedTournaments = [...tournaments.values()].sort((a, b) => b.date.localeCompare(a.date) || a.tournamentId.localeCompare(b.tournamentId));
  entries.sort((a, b) => dateOf(b.tournamentId).localeCompare(dateOf(a.tournamentId)) || a.tournamentId.localeCompare(b.tournamentId) || a.placement - b.placement || a.entryId.localeCompare(b.entryId));
  unmatched.sort((a, b) => a.source.localeCompare(b.source) || a.reason.localeCompare(b.reason) || a.raw.localeCompare(b.raw));
  return { rawFiles, tournaments: sortedTournaments, entries, unmatched };
}
