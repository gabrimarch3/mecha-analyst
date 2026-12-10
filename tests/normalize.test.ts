import { describe, expect, it } from "vitest";
import { normKey } from "../src/pipeline/catalog";
import { catalog } from "./helpers";

describe("normKey", () => {
  it("ignora maiuscole, spazi, trattini e punteggiatura", () => {
    expect(normKey("Wizard Rod")).toBe("wizardrod");
    expect(normKey("wizard-rod")).toBe("wizardrod");
    expect(normKey("WizardRod")).toBe("wizardrod");
    expect(normKey("  WIZARD_rod. ")).toBe("wizardrod");
  });
});

describe("Catalog", () => {
  it("risolve blade in CamelCase, con trattini e alias Hasbro/refusi", () => {
    expect(catalog.blades.get(normKey("SharkScale"))?.name).toBe("Shark Scale");
    expect(catalog.blades.get(normKey("shark-scale"))?.name).toBe("Shark Scale");
    expect(catalog.blades.get(normKey("Sword Dran"))?.name).toBe("Dran Sword");
    expect(catalog.blades.get(normKey("Colbalt Dragoon"))?.name).toBe("Cobalt Dragoon");
    expect(catalog.blades.get(normKey("HoverWyvern"))?.name).toBe("Wyvern Hover");
    expect(catalog.blades.get(normKey("Gill Shark"))?.name).toBe("Shark Gill");
  });

  it("risolve bit abbreviate solo tramite alias espliciti", () => {
    expect(catalog.resolveBitToken("H")).toEqual({ ok: true, value: "Hexa" });
    expect(catalog.resolveBitToken("LR")).toEqual({ ok: true, value: "Low Rush" });
    expect(catalog.resolveBitToken("fb")).toEqual({ ok: true, value: "Free Ball" });
    expect(catalog.resolveBitToken("LowRush")).toEqual({ ok: true, value: "Low Rush" });
    expect(catalog.resolveBitToken("Hx")).toMatchObject({ ok: false, reason: "unknown_bit", detail: "Hx" });
  });

  it("legge la bit nel testo libero dopo il ratchet", () => {
    const bit = (s: string) => {
      const r = catalog.resolveBitAfter(s);
      return r.ok ? r.value.bit : `ERR:${r.detail}`;
    };
    expect(bit("H (First Stage & Final Stage)")).toBe("Hexa");
    expect(bit("Hexa CobaltDragoon")).toBe("Hexa");
    expect(bit(" Low Rush, ")).toBe("Low Rush");
    expect(bit("LowRush  WizardRod")).toBe("Low Rush");
    expect(bit("LR (Final)")).toBe("Low Rush");
    expect(bit("Free Ball")).toBe("Free Ball");
    expect(bit("FB  KnightMail")).toBe("Free Ball");
    expect(bit("Hx")).toBe("ERR:Hx");
  });

  it("non accetta ratchet fuori catalogo", () => {
    expect(catalog.resolveRatchet("1", "60")).toEqual({ ok: true, value: "1-60" });
    expect(catalog.resolveRatchet("2", "55")).toMatchObject({ ok: false, reason: "unknown_ratchet" });
  });

  it("riconosce lock chip + main blade CX e assist abbreviate", () => {
    expect(catalog.cxBlades.get("pegasusblast")).toEqual({ lockChip: "Pegasus", mainBlade: "Blast" });
    expect(catalog.resolveAssist("W")).toEqual({ ok: true, value: "Wheel" });
    expect(catalog.resolveAssist("Heavy")).toEqual({ ok: true, value: "Heavy" });
    expect(catalog.resolveAssist("Q")).toMatchObject({ ok: false, reason: "unknown_assist" });
  });
});
