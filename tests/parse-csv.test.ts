import { describe, expect, it } from "vitest";
import { comboLabel } from "../src/lib/build";
import { parseCsv, parseCsvText } from "../src/pipeline/parse-csv";
import { catalog } from "./helpers";

const HEAD = "tournamentId,name,date,ranked,stadium,playerCount,format,sourceUrl,placement,player,blade,ratchet,bit,lockChip,mainBlade,assistBlade";
const row = (placement: number, player: string, blade: string, ratchet: string, bit: string, cx = ",,") =>
  `t-csv,"Torneo, CSV",2026-11-01,true,Xtreme Stadium,24,3on3,https://example.org/c,${placement},${player},${blade},${ratchet},${bit},${cx}`;

describe("parseCsvText", () => {
  it("gestisce virgolette e virgole nei campi", () => {
    expect(parseCsvText('a,"b, c","d ""e"""\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });
});

describe("parseCsv", () => {
  it("raggruppa le righe in entry per giocatore e normalizza le parti", () => {
    const csv = [HEAD, row(1, "Nico", "WizardRod", "1-60", "H"), row(1, "Nico", "", "9-60", "LR", "Pegasus,Blast,W"), row(1, "Nico", "WizardRod", "1-60", "Hexa"), row(2, "Sara", "silver wolf", "9-60", "fb")].join("\n");
    const r = parseCsv(catalog, csv, "t.csv");
    expect(r.tournaments).toHaveLength(1);
    expect(r.tournaments[0].name).toBe("Torneo, CSV");
    expect(r.entries.map((e) => [e.entryId, e.combos.map(comboLabel)])).toEqual([
      ["t-csv#p1-nico", ["Wizard Rod 1-60 Hexa", "Pegasus Blast Wheel 9-60 Low Rush"]],
      ["t-csv#p2-sara", ["Silver Wolf 9-60 Free Ball"]],
    ]);
    expect(r.unmatched).toEqual([]);
  });

  it("mette in unmatched righe non valide con la riga grezza", () => {
    const csv = [HEAD, row(4, "X", "WizardRod", "1-60", "H"), row(1, "Y", "Pegasus", "1-60", "H"), row(1, "Z", "WizardRod", "1-60", "Hx")].join("\n");
    const r = parseCsv(catalog, csv, "t.csv");
    expect(r.unmatched.map((u) => u.reason)).toEqual(["no_placement", "ambiguous_blade", "unknown_bit"]);
    expect(r.unmatched[2].raw).toContain(",Z,WizardRod,1-60,Hx");
  });
});
