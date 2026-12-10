import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildData, reviewApply } from "../src/pipeline/build-data";
import { ROOT } from "./helpers";

function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), "meta-"));
  cpSync(join(ROOT, "data/catalog"), join(dir, "catalog"), { recursive: true });
  cpSync(join(ROOT, "data/fixtures/raw"), join(dir, "raw"), { recursive: true });
  return {
    dir,
    opts: { rawDir: join(dir, "raw"), catalogDir: join(dir, "catalog"), outDir: join(dir, "out"), reviewDir: join(dir, "review"), asOf: "2026-12-10", log: () => {} },
  };
}

describe("build:data", () => {
  it("è idempotente sugli stessi input", () => {
    const { dir, opts } = sandbox();
    buildData(opts);
    const first = readFileSync(join(dir, "out/latest/aggregates.json"), "utf8");
    buildData(opts);
    expect(readFileSync(join(dir, "out/latest/aggregates.json"), "utf8")).toBe(first);
  });

  it("scrive snapshot versionato, latest, indice e coda unmatched", () => {
    const { dir, opts } = sandbox();
    const r = buildData(opts);
    expect(r.demo).toBe(false);
    expect(r.dataset.tournaments.length).toBeGreaterThanOrEqual(6);
    expect(r.dataset.tournaments.every((t) => t.playerCount >= 8 && t.playerCount <= 80)).toBe(true);
    expect(r.dataset.entries.some((e) => e.combos.some((c) => c.kind === "cx"))).toBe(true);
    const index = JSON.parse(readFileSync(join(dir, "out/index.json"), "utf8"));
    expect(index.latest).toBe("2026-12-10");
    const review = JSON.parse(readFileSync(join(dir, "review/unmatched.json"), "utf8"));
    expect(review.count).toBe(r.unmatched.length);
    expect(r.unmatched.every((u) => u.tournamentId && u.raw)).toBe(true);
  });

  it("review:apply risolve uno scarto dopo aver aggiunto un alias, in modo idempotente", () => {
    const { dir, opts } = sandbox();
    buildData(opts);
    const aliasesPath = join(dir, "catalog/aliases.json");
    const aliases = JSON.parse(readFileSync(aliasesPath, "utf8"));
    aliases.bits.Hx = "Hexa";
    writeFileSync(aliasesPath, JSON.stringify(aliases));
    const first = reviewApply(opts);
    expect(first.resolved.map((u) => u.detail)).toEqual(["Hx"]);
    const second = reviewApply(opts);
    expect(second.resolved).toEqual([]);
    expect(second.remaining.length).toBe(first.remaining.length);
  });
});
