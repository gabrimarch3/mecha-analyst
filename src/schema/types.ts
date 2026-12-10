/**
 * Schema dati del tracker del meta Beyblade X.
 *
 * Tre livelli distinti per evitare il doppio conteggio nei deck 3on3:
 *   tournamentId → un torneo
 *   entryId      → un giocatore a podio in quel torneo (un piazzamento)
 *   Build        → una singola combo del suo deck
 * Una combo conta al massimo UNA presenza per entry, anche se scritta due volte
 * (es. "First Stage" e "Final Stage").
 */

export const SCHEMA_VERSION = 1;

export type Generation = "BX" | "UX" | "CX";
export type Placement = 1 | 2 | 3;

/** Build standard BX/UX: blade + ratchet + bit. */
export interface StandardBuild {
  kind: "standard";
  generation: "BX" | "UX";
  blade: string;
  ratchet: string;
  bit: string;
}

/** Build CX: lock chip + main blade (+ assist blade opzionale) + ratchet + bit. */
export interface CXBuild {
  kind: "cx";
  generation: "CX";
  lockChip: string;
  mainBlade: string;
  assistBlade: string | null;
  ratchet: string;
  bit: string;
}

export type Build = StandardBuild | CXBuild;

export interface Tournament {
  tournamentId: string;
  name: string;
  /** Data ISO (YYYY-MM-DD). */
  date: string;
  ranked: boolean;
  stadium: string;
  playerCount: number;
  sourceUrl: string;
  format?: string;
}

export interface PodiumEntry {
  tournamentId: string;
  entryId: string;
  placement: Placement;
  player: string | null;
  combos: Build[];
}

export type UnmatchedReason =
  | "unknown_blade"
  | "ambiguous_blade"
  | "unknown_ratchet"
  | "unknown_bit"
  | "unknown_assist"
  | "no_placement"
  | "invalid_tournament"
  | "duplicate_tournament"
  | "invalid_row";

export interface UnmatchedRecord {
  tournamentId: string | null;
  entryId: string | null;
  /** Riga grezza così come compare nella sorgente. */
  raw: string;
  reason: UnmatchedReason;
  /** Dettaglio leggibile (es. il token non riconosciuto). */
  detail: string;
  /** File sorgente in data/raw/. */
  source: string;
}

// ---------- Catalogo (data/catalog) ----------

export interface CatalogBlade {
  name: string;
  generation: "BX" | "UX";
}

export interface PartsCatalog {
  blades: CatalogBlade[];
  ratchets: string[];
  bits: string[];
  cx: {
    lockChips: string[];
    mainBlades: string[];
    assistBlades: string[];
  };
}

/** Alias espliciti: chiave = forma alternativa, valore = nome canonico. */
export interface AliasesCatalog {
  blades: Record<string, string>;
  bits: Record<string, string>;
  ratchets: Record<string, string>;
  lockChips: Record<string, string>;
  mainBlades: Record<string, string>;
  assistBlades: Record<string, string>;
}

// ---------- Output (data/out) ----------

export interface Dataset {
  schemaVersion: number;
  asOf: string;
  tournaments: Tournament[];
  entries: PodiumEntry[];
}

export type PartType = "blade" | "ratchet" | "bit" | "lockChip" | "mainBlade" | "assistBlade";
export const PART_TYPES: PartType[] = ["blade", "ratchet", "bit", "lockChip", "mainBlade", "assistBlade"];

export interface Range {
  from: string; // incluso
  to: string; // incluso
}

interface RowStats {
  /** Numero di entry (giocatori a podio) che hanno usato la combo/parte. */
  presences: number;
  /** Tornei distinti in cui compare. */
  tournaments: number;
  /** presences / entry totali nella finestra. */
  share: number;
  /** Punteggio pesato (vedi src/pipeline/scoring.ts). */
  score: number;
  prevPresences: number;
  prevScore: number;
  deltaPresences: number;
  deltaScore: number;
  /** Non presente nella finestra precedente. */
  isNew: boolean;
  /** Fino a 5 tornei sorgente (più recenti prima). */
  sources: string[];
}

export interface ComboRow extends RowStats {
  comboKey: string;
  label: string;
  generation: Generation;
  build: Build;
  wins: number;
}

export interface PartRow extends RowStats {
  partType: PartType;
  name: string;
  generation: Generation | null;
}

export interface AggregateView {
  key: string;
  window: number;
  rankedOnly: boolean;
  stadium: string; // "all" oppure nome stadio
  minPlayers: number;
  range: Range;
  previousRange: Range;
  totals: { tournaments: number; entries: number; previousEntries: number };
  combos: ComboRow[];
  parts: Record<PartType, PartRow[]>;
}

export interface Aggregates {
  schemaVersion: number;
  /** Classifica WBO Leagues (snapshot settimanali dei totali), se presente in data/raw/wbo-usage. */
  wboUsage: import("../pipeline/usage").UsageReport | null;
  asOf: string;
  /** true se generato dalle fixture di esempio (data/raw vuota): il bot non pubblica. */
  demo: boolean;
  scoring: { placementWeights: Record<Placement, number>; formula: string };
  windows: number[];
  stadiums: string[];
  minPlayerOptions: number[];
  tournaments: Record<string, Pick<Tournament, "name" | "date" | "sourceUrl" | "playerCount" | "ranked" | "stadium">>;
  views: Record<string, AggregateView>;
}

export interface QualityReport {
  schemaVersion: number;
  asOf: string;
  demo: boolean;
  rawDir: string;
  generatedAt: string;
  rawFiles: string[];
  tournamentsIncluded: { tournamentId: string; name: string; date: string; entries: number; combos: number; sourceUrl: string }[];
  totals: { tournaments: number; entries: number; combos: number; unmatched: number };
  unmatchedByReason: Partial<Record<UnmatchedReason, number>>;
  methodology: string[];
}

export interface SnapshotIndex {
  latest: string | null;
  snapshots: { asOf: string; generatedAt: string; demo: boolean; tournaments: number; entries: number; unmatched: number }[];
}

export function viewKey(window: number, rankedOnly: boolean, stadium: string, minPlayers: number): string {
  return `w${window}|${rankedOnly ? "ranked" : "all"}|${stadium}|min${minPlayers}`;
}
