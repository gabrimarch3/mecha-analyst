/**
 * Pipeline completa: data/raw → data/out (snapshot versionato) + data/review/unmatched.json.
 * Deterministica e idempotente: stessi input + stesso asOf = stessi file.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  SCHEMA_VERSION,
  type Aggregates,
  type Dataset,
  type Generation,
  type QualityReport,
  type SnapshotIndex,
  type UnmatchedRecord,
} from "../schema/types";
import { buildAggregates } from "./aggregate";
import { Catalog } from "./catalog";
import { readStoredPosts } from "../ingest/wbo-thread-core";
import { ingestDir, listRawFiles } from "./ingest";
import { SCORING_FORMULA } from "./scoring";
import { buildUsageReport, loadUsageSnapshots } from "./usage";

export interface BuildOptions {
  rawDir?: string;
  fixturesDir?: string;
  catalogDir?: string;
  outDir?: string;
  reviewDir?: string;
  /** Data di riferimento (YYYY-MM-DD). Default: oggi (Europe/Rome). */
  asOf?: string;
  log?: (msg: string) => void;
}

export interface BuildResult {
  asOf: string;
  demo: boolean;
  dataset: Dataset;
  aggregates: Aggregates;
  quality: QualityReport;
  unmatched: UnmatchedRecord[];
  outDir: string;
}

export function todayRome(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

const writeJson = (path: string, data: unknown) => writeFileSync(path, JSON.stringify(data, null, 2) + "\n");

export const METHODOLOGY = [
  "Contiamo solo le presenze a podio (1°–3° posto) riportate dagli organizzatori. Non è un win-rate.",
  "Survivorship bias: vediamo solo le combo di chi arriva a podio, non quelle eliminate ai gironi né quanto sono state usate in totale. Una combo assente non è per forza debole.",
  "Una presenza = un giocatore a podio (entry). In un deck 3on3 ogni combo conta una volta per giocatore, anche se dichiarata per più fasi; i giocatori, le combo e i tornei sono contati separatamente (tournamentId, entryId, combo).",
  `Punteggio pesato: ${SCORING_FORMULA}. I tornei più grandi pesano di più.`,
  "Le finestre (30/60/90 giorni) terminano alla data dello snapshot; il delta confronta con la finestra precedente di pari durata.",
  "Per i tornei presi dal megathread WBO il numero di giocatori, se non scritto nel post, è sconosciuto (0): pesano il minimo e sono esclusi dai filtri \"giocatori minimi\". Lo stadio non è indicato.",
  "Classifica WBO Leagues: totali di sempre degli utilizzi a podio pubblicati dalla WBO, salvati a mano dal browser una volta a settimana. Il trend è la differenza tra due salvataggi consecutivi.",
  "Le righe che non riusciamo a interpretare con certezza non vengono indovinate: finiscono in data/review/unmatched.json e vanno risolte aggiungendo alias in data/catalog/aliases.json.",
];

export function buildData(opts: BuildOptions = {}): BuildResult {
  const log = opts.log ?? ((m: string) => console.log(m));
  const rawDir = opts.rawDir ?? "data/raw";
  const fixturesDir = opts.fixturesDir ?? "data/fixtures/raw";
  const outDir = opts.outDir ?? "data/out";
  const reviewDir = opts.reviewDir ?? "data/review";
  const asOf = opts.asOf ?? todayRome();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) throw new Error(`asOf non valido: ${asOf}`);

  const catalog = Catalog.load(opts.catalogDir ?? "data/catalog");

  let sourceDir = rawDir;
  let demo = false;
  const hasThread = readStoredPosts(join(rawDir, "wbo-thread")).length > 0;
  if (listRawFiles(rawDir).length === 0 && !hasThread) {
    sourceDir = fixturesDir;
    demo = true;
    log(`⚠️  ${rawDir} è vuota: uso i DATI DI ESEMPIO in ${fixturesDir} (snapshot marcato demo, il bot non lo pubblica).`);
  }

  const ing = ingestDir(catalog, sourceDir);
  const dataset: Dataset = { schemaVersion: SCHEMA_VERSION, asOf, tournaments: ing.tournaments.filter((t) => t.date <= asOf), entries: [] };
  const included = new Set(dataset.tournaments.map((t) => t.tournamentId));
  dataset.entries = ing.entries.filter((e) => included.has(e.tournamentId));

  const bladeGen = new Map<string, Generation>(
    [...catalog.blades.values()].map((b) => [b.name, b.generation]),
  );
  const aggregates = buildAggregates(dataset, bladeGen, demo);
  aggregates.wboUsage = buildUsageReport(loadUsageSnapshots(join(rawDir, "wbo-usage")), asOf);

  const unmatchedByReason: QualityReport["unmatchedByReason"] = {};
  for (const u of ing.unmatched) unmatchedByReason[u.reason] = (unmatchedByReason[u.reason] ?? 0) + 1;
  const generatedAt = new Date().toISOString();
  const quality: QualityReport = {
    schemaVersion: SCHEMA_VERSION,
    asOf,
    demo,
    rawDir: sourceDir,
    generatedAt,
    rawFiles: [
      ...ing.rawFiles,
      ...(ing.wboPosts ? [`wbo-thread/ (${ing.wboPosts} post)`] : []),
      ...(aggregates.wboUsage ? aggregates.wboUsage.snapshots.map((d) => `wbo-usage/${d}.json`) : []),
    ],
    tournamentsIncluded: dataset.tournaments.map((t) => {
      const es = dataset.entries.filter((e) => e.tournamentId === t.tournamentId);
      return { tournamentId: t.tournamentId, name: t.name, date: t.date, entries: es.length, combos: es.reduce((n, e) => n + e.combos.length, 0), sourceUrl: t.sourceUrl };
    }),
    totals: {
      tournaments: dataset.tournaments.length,
      entries: dataset.entries.length,
      combos: dataset.entries.reduce((n, e) => n + e.combos.length, 0),
      unmatched: ing.unmatched.length,
    },
    unmatchedByReason,
    methodology: METHODOLOGY,
  };

  // Scrittura: snapshot versionato + copia "latest" + indice
  const snapDir = join(outDir, "snapshots", asOf);
  const latestDir = join(outDir, "latest");
  for (const d of [snapDir, latestDir, reviewDir]) mkdirSync(d, { recursive: true });
  for (const dir of [snapDir, latestDir]) {
    writeJson(join(dir, "dataset.json"), dataset);
    writeJson(join(dir, "aggregates.json"), aggregates);
    writeJson(join(dir, "quality.json"), quality);
  }
  writeJson(join(reviewDir, "unmatched.json"), { asOf, count: ing.unmatched.length, records: ing.unmatched });

  const indexPath = join(outDir, "index.json");
  const index: SnapshotIndex = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath, "utf8")) : { latest: null, snapshots: [] };
  index.snapshots = index.snapshots.filter((s) => s.asOf !== asOf);
  index.snapshots.push({ asOf, generatedAt, demo, tournaments: quality.totals.tournaments, entries: quality.totals.entries, unmatched: quality.totals.unmatched });
  index.snapshots.sort((a, b) => b.asOf.localeCompare(a.asOf));
  index.latest = index.snapshots[0]?.asOf ?? null;
  writeJson(indexPath, index);

  if (aggregates.wboUsage) {
    const u = aggregates.wboUsage;
    log(`📊 WBO Leagues: snapshot ${u.latest.capturedOn}, ${u.latest.totals.usages} utilizzi${u.previous ? `, +${u.newUsages} dal ${u.previous.capturedOn}` : " (primo snapshot: il trend parte dal prossimo)"}.`);
  }
  log(`✅ Snapshot ${asOf}${demo ? " (DEMO)" : ""}: ${quality.totals.tournaments} tornei, ${quality.totals.entries} entry a podio, ${quality.totals.combos} combo, ${quality.totals.unmatched} da revisionare.`);
  return { asOf, demo, dataset, aggregates, quality, unmatched: ing.unmatched, outDir };
}

/** review:apply — rilegge aliases.json, riprocessa e dice cosa è stato risolto. */
export function reviewApply(opts: BuildOptions = {}) {
  const log = opts.log ?? ((m: string) => console.log(m));
  const reviewPath = join(opts.reviewDir ?? "data/review", "unmatched.json");
  const keyOf = (u: UnmatchedRecord) => `${u.source}|${u.reason}|${u.raw}|${u.detail}`;
  const before: UnmatchedRecord[] = existsSync(reviewPath) ? JSON.parse(readFileSync(reviewPath, "utf8")).records ?? [] : [];
  const result = buildData(opts);
  const afterKeys = new Set(result.unmatched.map(keyOf));
  const beforeKeys = new Set(before.map(keyOf));
  const resolved = before.filter((u) => !afterKeys.has(keyOf(u)));
  const added = result.unmatched.filter((u) => !beforeKeys.has(keyOf(u)));
  log(`🔁 Revisione: ${resolved.length} risolti, ${added.length} nuovi, ${result.unmatched.length} ancora da revisionare.`);
  for (const u of resolved) log(`   ✔ risolto  [${u.reason}] ${u.detail} — ${u.raw}`);
  for (const u of result.unmatched) log(`   • aperto   [${u.reason}] ${u.detail} — ${u.raw}`);
  return { resolved, added, remaining: result.unmatched };
}
