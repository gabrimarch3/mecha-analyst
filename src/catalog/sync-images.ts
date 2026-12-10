/**
 * npm run catalog:images -- --dir <clone locale> [--commit <sha>]
 *
 * Genera data/catalog/images.json dal repository
 * https://github.com/Sun-After-the-Reign/Beyblade-X-Parts-Image-Database
 * (clonato a mano, es. `git clone --depth 1 https://github.com/Sun-After-the-Reign/Beyblade-X-Parts-Image-Database /tmp/bx-img`).
 *
 * Le immagini NON vengono copiate qui: il bot le linka da GitHub, fissate a un commit.
 * Rilancialo quando escono parti nuove.
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { normKey } from "../pipeline/catalog";

const REPO = "Sun-After-the-Reign/Beyblade-X-Parts-Image-Database";
const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const dir = opt("dir");
if (!dir || !existsSync(dir)) {
  console.error("Uso: npm run catalog:images -- --dir <clone locale del repository immagini> [--commit <sha>]");
  process.exit(1);
}
const commit = opt("commit") ?? execSync("git rev-parse HEAD", { cwd: dir }).toString().trim();

function index(folder: string, key: (stem: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of readdirSync(join(dir!, folder)).sort()) {
    const { name, ext } = parse(f);
    if (ext.toLowerCase() !== ".png" || name === "Base") continue;
    const k = key(name);
    if (k && !out[k]) out[k] = `${folder}/${f}`;
  }
  return out;
}

const manifest = {
  $comment: "Generato da src/catalog/sync-images.ts. Immagini (foto ufficiali Takara Tomy) raccolte da Sun-After-the-Reign: linkate, non copiate.",
  source: `https://github.com/${REPO}`,
  commit,
  baseUrl: `https://raw.githubusercontent.com/${REPO}/${commit}/`,
  blades: index("Blade", normKey),
  ratchets: index("Ratchet", (s) => s.toUpperCase()),
  bits: index("Bit", normKey),
  icons: index("Icon", (s) => s.toUpperCase()),
};
writeFileSync("data/catalog/images.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(`✅ data/catalog/images.json: ${Object.keys(manifest.blades).length} blade/parti CX, ${Object.keys(manifest.ratchets).length} ratchet, ${Object.keys(manifest.bits).length} bit, ${Object.keys(manifest.icons).length} icone (commit ${commit.slice(0, 7)}).`);
