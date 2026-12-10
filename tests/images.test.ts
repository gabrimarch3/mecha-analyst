import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Images, type ImageManifest } from "../src/lib/images";
import { ROOT } from "./helpers";

const manifest = JSON.parse(readFileSync(resolve(ROOT, "data/catalog/images.json"), "utf8")) as ImageManifest;
const images = new Images(manifest);
const parts = JSON.parse(readFileSync(resolve(ROOT, "data/catalog/parts.json"), "utf8"));

describe("Images", () => {
  it("costruisce URL fissati al commit e codifica gli spazi", () => {
    expect(images.blade("Wizard Rod")).toBe(`${manifest.baseUrl}Blade/WizardRod.png`);
    expect(images.bit("Low Rush")).toBe(`${manifest.baseUrl}Bit/Low%20Rush.png`);
    expect(images.ratchet("1-60")).toBe(`${manifest.baseUrl}Ratchet/1-60.png`);
    expect(manifest.baseUrl).toContain(manifest.commit);
  });

  it("trova la blade anche con le parole invertite", () => {
    expect(images.blade("Hover Wyvern")).toBe(images.blade("Wyvern Hover"));
  });

  it("per le CX usa main blade come foto e lock chip come icona", () => {
    const img = images.combo({ kind: "cx", generation: "CX", lockChip: "Pegasus", mainBlade: "Blast", assistBlade: "Wheel", ratchet: "9-60", bit: "Low Rush" });
    expect(img.blade).toContain("Blade/Blast.png");
    expect(img.badge).toContain("Blade/Pegasus.png");
    expect(img.bit).toContain("Bit/Low%20Rush.png");
  });

  it("copre tutti i ratchet, bit e parti CX del catalogo", () => {
    expect(parts.ratchets.filter((r: string) => !images.ratchet(r))).toEqual([]);
    expect(parts.bits.filter((b: string) => !images.bit(b))).toEqual([]);
    const cx = [...parts.cx.lockChips, ...parts.cx.mainBlades, ...parts.cx.assistBlades];
    expect(cx.filter((n: string) => !images.blade(n))).toEqual([]);
  });

  it("restituisce null senza manifest o per parti senza immagine", () => {
    expect(new Images(null).blade("Wizard Rod")).toBeNull();
    expect(images.blade("Parte Inesistente")).toBeNull();
  });
});
