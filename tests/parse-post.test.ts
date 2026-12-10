import { describe, expect, it } from "vitest";
import { comboLabel } from "../src/lib/build";
import { findPlacements, parsePost } from "../src/pipeline/parse-post";
import { catalog, header } from "./helpers";

const labels = (text: string) => {
  const r = parsePost(catalog, header() + text, "test.txt");
  return { r, combos: r.entries.map((e) => [e.placement, e.player, e.combos.map(comboLabel)]) };
};

describe("findPlacements", () => {
  it("ignora First/Final Stage e '(first and second)'", () => {
    const text = "1st: Ale WizardRod 1-60H (First Stage & Final Stage) X 1-60H (first and second\n2nd Place: Bo";
    expect(findPlacements(text).map((m) => m.placement)).toEqual([1, 2]);
  });
  it("accetta #1/#2/#3, FIRST/SECOND/THIRD e 1st/2nd/3rd", () => {
    expect(findPlacements("🏆#1 a 🏆#2 b 🏆#3 c").map((m) => m.placement)).toEqual([1, 2, 3]);
    expect(findPlacements("FIRST: a SECOND: b THIRD: c").map((m) => m.placement)).toEqual([1, 2, 3]);
  });
});

describe("parsePost", () => {
  it("estrae deck 3on3 sporchi con abbreviazioni e nomi attaccati", () => {
    const { combos } = labels(
      "1st Place: ale WizardRod 1-60H (First Stage & Final Stage) SharkScale 1-70LR •HoverWyvern 9-60K\n" +
        "2nd Place: Mike-77  Cobalt Dragoon 5-60 Elevate (First & Final) Silver Wolf 9-60 FB\n" +
        "3rd Place: gio ShARKSCALE 1-70 low rush  Wizard-Rod 9-60Ball",
    );
    expect(combos).toEqual([
      [1, "ale", ["Wizard Rod 1-60 Hexa", "Shark Scale 1-70 Low Rush", "Hover Wyvern 9-60 Kick"]],
      [2, "Mike-77", ["Cobalt Dragoon 5-60 Elevate", "Silver Wolf 9-60 Free Ball"]],
      [3, "gio", ["Shark Scale 1-70 Low Rush", "Wizard Rod 9-60 Ball"]],
    ]);
  });

  it("riconosce le CX con assist attaccata, abbreviata o staccata", () => {
    const { combos } = labels(
      "1st: a PegasusBlast W9-60LR SolEclipse Heavy9-60Jolt\n2nd: b EmperorMight Heavy 3-60LR\n3rd: c Pegasus Blast 9-60 Low Rush",
    );
    expect(combos).toEqual([
      [1, "a", ["Pegasus Blast Wheel 9-60 Low Rush", "Sol Eclipse Heavy 9-60 Jolt"]],
      [2, "b", ["Emperor Might Heavy 3-60 Low Rush"]],
      [3, "c", ["Pegasus Blast 9-60 Low Rush"]],
    ]);
  });

  it("non conta due volte la stessa combo dichiarata per due fasi", () => {
    const { combos } = labels("1st: a WizardRod 1-60H (First Stage) WizardRod 1-60Hexa (Final Stage)");
    expect(combos).toEqual([[1, "a", ["Wizard Rod 1-60 Hexa"]]]);
  });

  it("manda in unmatched blade/bit/ratchet/assist sconosciuti senza forzarli", () => {
    const { r, combos } = labels(
      "1st: a MysteryHorn 3-60F WizardRod 1-60Hx SilverWolf 2-55FB WizardRod 1-60H\n2nd: b Dran 1-60R PegasusBlast Q9-60LR WizardRod W1-60H",
    );
    expect(combos).toEqual([[1, "a", ["Wizard Rod 1-60 Hexa"]]]);
    expect(r.unmatched.map((u) => [u.reason, u.entryId])).toEqual([
      ["unknown_blade", "t-test#p1-1"],
      ["unknown_bit", "t-test#p1-1"],
      ["unknown_ratchet", "t-test#p1-1"],
      ["ambiguous_blade", "t-test#p2-1"],
      ["unknown_assist", "t-test#p2-1"],
      ["unknown_assist", "t-test#p2-1"],
    ]);
    expect(r.unmatched[0]).toMatchObject({ tournamentId: "t-test", detail: "MysteryHorn", source: "test.txt" });
    expect(r.unmatched[0].raw).toContain("MysteryHorn 3-60F");
  });

  it("segnala combo senza piazzamento e ignora date/numeri che non sono ratchet", () => {
    const { r, combos } = labels("Data 2026-12-01, punteggio 4-3, round 12-08\nWizardRod 1-60H\n1st: a SharkScale 1-70LR");
    expect(combos).toEqual([[1, "a", ["Shark Scale 1-70 Low Rush"]]]);
    expect(r.unmatched.map((u) => u.reason)).toEqual(["no_placement"]);
  });

  it("gestisce più giocatori con lo stesso piazzamento (es. due terzi posti)", () => {
    const { r } = labels("3rd: a WizardRod 1-60H\n3rd: b SharkScale 1-70LR");
    expect(r.entries.map((e) => e.entryId)).toEqual(["t-test#p3-1", "t-test#p3-2"]);
  });

  it("rifiuta metadati torneo non validi", () => {
    const r = parsePost(catalog, header({ date: "06/12/2026" }) + "1st: a WizardRod 1-60H", "bad.txt");
    expect(r.tournament).toBeNull();
    expect(r.unmatched[0]).toMatchObject({ reason: "invalid_tournament" });
    const r2 = parsePost(catalog, "1st: a WizardRod 1-60H", "nometa.txt");
    expect(r2.unmatched[0].reason).toBe("invalid_tournament");
  });
});
