import { describe, expect, it } from "vitest";
import { NotUsagePageError, parseUsageHtml, unflatten, type UsageSnapshot } from "../src/ingest/wbo-usage-core";
import { buildUsageReport } from "../src/pipeline/usage";

/** Pagina Nuxt finta in formato devalue, come quella salvata da WBO Leagues. */
function fakePage(combos: { s: string; parts: [string, string][]; usage: number; bladeId?: number }[], total: number) {
  const arr: unknown[] = [];
  const push = (v: unknown) => (arr.push(v), arr.length - 1);
  const ref = (v: unknown): number => {
    if (Array.isArray(v)) {
      const i = push(null);
      arr[i] = v.map(ref);
      return i;
    }
    if (v && typeof v === "object") {
      const i = push(null);
      arr[i] = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ref(x)]));
      return i;
    }
    return push(v);
  };
  const root = {
    data: {
      "parts-x-catalog": { Blades: [{ ID: 97, Name: "WizardRod", System: "UX", Aliases: ["Wizard Rod"] }] },
      "winning-combos-usage-/api/winning-combos/x-{}": {
        Combos: combos.map((c) => ({
          ComboString: c.s,
          Parts: c.parts.map(([PartType, PartName]) => ({ PartType, PartName })),
          UsageCount: c.usage,
          EventCount: c.usage,
          PlayerCount: c.usage,
          ...(c.bladeId ? { BladeID: c.bladeId } : {}),
        })),
        TotalUsages: total,
        TotalUniqueCombos: combos.length,
        TotalBladers: 10,
      },
    },
  };
  // devalue: l'elemento 0 è la radice
  arr.push(null);
  const rootIdx = ref(root);
  arr[0] = ["Reactive", rootIdx];
  return `<html><head><title>Winning Combo Usage - X Format</title></head><body><table><tr><td>1</td></tr></table><script type="application/json" id="__NUXT_DATA__" data-ssr="true">${JSON.stringify(arr)}</script></body></html>`;
}

const WR: [string, string][] = [["blade", "WizardRod"], ["ratchet", "1-60"], ["bit", "Hexa"]];
const CX: [string, string][] = [["lockChip", "Emperor"], ["blade", "Blast"], ["assistBlade", "Heavy"], ["ratchet", "9-60"], ["bit", "Kick"]];

describe("parseUsageHtml", () => {
  it("decodifica il payload devalue con tutte le combo, non solo quelle a schermo", () => {
    const snap = parseUsageHtml(fakePage([{ s: "WizardRod 1-60H", parts: WR, usage: 10, bladeId: 97 }, { s: "EmperorBlast H9-60K", parts: CX, usage: 4 }], 14), "2026-12-10");
    expect(snap.totals).toEqual({ usages: 14, uniqueCombos: 2, bladers: 10 });
    expect(snap.filters).toEqual({});
    expect(snap.combos[0]).toMatchObject({ combo: "WizardRod 1-60H", bladeDisplay: "Wizard Rod", generation: "UX", usage: 10 });
    expect(snap.combos[1]).toMatchObject({ generation: "CX", parts: { lockChip: "Emperor", blade: "Blast", assistBlade: "Heavy" } });
  });

  it("riconosce la pagina di attesa di Cloudflare e lo dice chiaramente", () => {
    const cf = "<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><script src=\"/cdn-cgi/challenge-platform/x\"></script></body></html>";
    expect(() => parseUsageHtml(cf, "2026-12-10")).toThrow(NotUsagePageError);
    expect(() => parseUsageHtml(cf, "2026-12-10")).toThrow(/Cloudflare/);
  });

  it("unflatten gestisce wrapper Reactive e riferimenti condivisi", () => {
    expect(unflatten([["Reactive", 1], { a: 2, b: 2 }, "x"])).toEqual({ a: "x", b: "x" });
  });
});

describe("buildUsageReport", () => {
  const snap = (date: string, wr: number, cx: number): UsageSnapshot => ({
    schemaVersion: 1,
    source: "https://leagues.worldbeyblade.org/winning-combos/x",
    capturedOn: date,
    filters: {},
    totals: { usages: wr + cx, uniqueCombos: 2, bladers: 5 },
    combos: [
      { combo: "WizardRod 1-60H", parts: Object.fromEntries(WR), bladeDisplay: "Wizard Rod", generation: "UX", usage: wr, events: wr, players: wr },
      { combo: "EmperorBlast H9-60K", parts: Object.fromEntries(CX), bladeDisplay: "Blast", generation: "CX", usage: cx, events: cx, players: cx },
    ],
  });

  it("al primo snapshot mostra i totali senza delta", () => {
    const r = buildUsageReport([snap("2026-12-03", 10, 4)], "2026-12-10")!;
    expect(r.previous).toBeNull();
    expect(r.newUsages).toBeNull();
    expect(r.risers).toEqual([]);
    expect(r.combos[0]).toMatchObject({ label: "Wizard Rod 1-60 Hexa", total: 10, delta: null });
    expect(r.combos[1].label).toBe("Emperor Blast Heavy 9-60 Kick");
  });

  it("calcola i nuovi podi della settimana confrontando due snapshot", () => {
    const r = buildUsageReport([snap("2026-12-03", 10, 4), snap("2026-12-10", 12, 9)], "2026-12-10")!;
    expect(r.newUsages).toBe(7);
    expect(r.risers.map((x) => [x.combo, x.delta])).toEqual([["EmperorBlast H9-60K", 5], ["WizardRod 1-60H", 2]]);
    expect(r.parts.lockChip[0]).toMatchObject({ name: "Emperor", total: 9, delta: 5 });
    expect(r.parts.blade.map((p) => p.name)).toEqual(["Wizard Rod", "Blast"]);
  });

  it("ignora gli snapshot successivi alla data di riferimento", () => {
    const r = buildUsageReport([snap("2026-12-03", 10, 4), snap("2026-12-17", 20, 4)], "2026-12-10")!;
    expect(r.latest.capturedOn).toBe("2026-12-03");
  });
});
