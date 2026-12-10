import { describe, expect, it } from "vitest";
import { buildView, windowRanges } from "../src/pipeline/aggregate";
import { presenceScore } from "../src/pipeline/scoring";
import type { Build, Dataset, Generation, PodiumEntry, Tournament } from "../src/schema/types";

const std = (blade: string, ratchet: string, bit: string): Build => ({ kind: "standard", generation: "UX", blade, ratchet, bit });
const T = (id: string, date: string, playerCount: number, ranked = true, stadium = "Xtreme Stadium"): Tournament => ({
  tournamentId: id, name: id, date, ranked, stadium, playerCount, sourceUrl: `https://example.org/${id}`,
});
const E = (tid: string, placement: 1 | 2 | 3, combos: Build[], n = 1): PodiumEntry => ({ tournamentId: tid, entryId: `${tid}#p${placement}-${n}`, placement, player: null, combos });
const gen = new Map<string, Generation>([["Wizard Rod", "UX"], ["Shark Scale", "UX"]]);
const all = { rankedOnly: false, stadium: "all", minPlayers: 0 };

const WR = std("Wizard Rod", "1-60", "Hexa");
const WR2 = std("Wizard Rod", "9-60", "Ball");
const SS = std("Shark Scale", "1-70", "Low Rush");

describe("scoring", () => {
  it("peso piazzamento × log2(max(giocatori, 4))", () => {
    expect(presenceScore(1, 64)).toBe(18);
    expect(presenceScore(3, 2)).toBe(2); // minimo 4 giocatori
    expect(presenceScore(2, 16)).toBe(8);
  });
});

describe("windowRanges", () => {
  it("finestra di N giorni inclusiva e finestra precedente contigua", () => {
    expect(windowRanges("2026-12-10", 30)).toEqual({
      current: { from: "2026-11-11", to: "2026-12-10" },
      previous: { from: "2026-10-12", to: "2026-11-10" },
    });
  });
});

describe("buildView", () => {
  const ds: Dataset = {
    schemaVersion: 1,
    asOf: "2026-12-10",
    tournaments: [T("a", "2026-12-01", 32), T("b", "2026-11-20", 8, false, "Wide"), T("old", "2026-10-20", 16)],
    entries: [
      // stesso giocatore con WR in due fasi + due combo che condividono la blade Wizard Rod
      E("a", 1, [WR, WR, WR2]),
      E("a", 2, [SS, WR]),
      E("b", 1, [SS]),
      E("old", 1, [WR]),
    ],
  };

  it("conta una presenza per entry (niente doppio conteggio nel deck 3on3)", () => {
    const v = buildView(ds, 30, all, gen);
    const wr = v.combos.find((c) => c.label === "Wizard Rod 1-60 Hexa")!;
    expect(wr.presences).toBe(2); // entry a#1 e a#2
    expect(wr.tournaments).toBe(1);
    expect(wr.score).toBe(Math.round((presenceScore(1, 32) + presenceScore(2, 32)) * 100) / 100);
    const blade = v.parts.blade.find((p) => p.name === "Wizard Rod")!;
    expect(blade.presences).toBe(2); // a#1 ha due combo Wizard Rod ma conta 1
    expect(v.totals).toEqual({ tournaments: 2, entries: 3, previousEntries: 1 });
  });

  it("calcola share e delta rispetto alla finestra precedente", () => {
    const v = buildView(ds, 30, all, gen);
    const wr = v.combos.find((c) => c.label === "Wizard Rod 1-60 Hexa")!;
    expect(wr.share).toBeCloseTo(2 / 3, 3);
    expect(wr.prevPresences).toBe(1);
    expect(wr.deltaPresences).toBe(1);
    expect(wr.isNew).toBe(false);
    expect(v.combos.find((c) => c.label === "Shark Scale 1-70 Low Rush")!.isNew).toBe(true);
  });

  it("applica i filtri ranked, stadio e giocatori minimi", () => {
    expect(buildView(ds, 30, { ...all, rankedOnly: true }, gen).totals.tournaments).toBe(1);
    expect(buildView(ds, 30, { ...all, stadium: "Wide" }, gen).totals.tournaments).toBe(1);
    expect(buildView(ds, 30, { ...all, minPlayers: 16 }, gen).totals.tournaments).toBe(1);
  });

  it("ordina per punteggio pesato e riporta le fonti", () => {
    const v = buildView(ds, 90, all, gen);
    expect(v.combos[0].label).toBe("Wizard Rod 1-60 Hexa");
    expect(v.combos[0].sources).toEqual(["a", "old"]);
  });
});
