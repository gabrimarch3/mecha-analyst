/** Lettura dei JSON pre-aggregati (solo lato server, al build). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Aggregates, QualityReport, SnapshotIndex, UnmatchedRecord } from "../src/schema/types";

const OUT = join(process.cwd(), "data/out");

function read<T>(path: string): T | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null;
}

export const loadAggregates = () => read<Aggregates>(join(OUT, "latest/aggregates.json"));
export const loadQuality = () => read<QualityReport>(join(OUT, "latest/quality.json"));
export const loadIndex = () => read<SnapshotIndex>(join(OUT, "index.json"));
export const loadUnmatched = () => read<{ asOf: string; count: number; records: UnmatchedRecord[] }>(join(process.cwd(), "data/review/unmatched.json"));
