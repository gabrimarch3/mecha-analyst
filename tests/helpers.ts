import { Catalog } from "../src/pipeline/catalog";
import { resolve } from "node:path";

export const ROOT = resolve(__dirname, "..");
export const catalog = Catalog.load(resolve(ROOT, "data/catalog"));

export const header = (over: Record<string, string | number | boolean> = {}) => {
  const meta = {
    tournamentId: "t-test",
    name: "Test",
    date: "2026-12-01",
    ranked: true,
    stadium: "Xtreme Stadium",
    playerCount: 16,
    sourceUrl: "https://example.org/t",
    ...over,
  };
  return `---\n${Object.entries(meta)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n")}\n---\n`;
};
