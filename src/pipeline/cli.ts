/**
 * npm run build:data [-- --as-of 2026-12-10] [--raw data/raw]
 * npm run review:apply [-- --as-of ...]
 */
import { buildData, reviewApply } from "./build-data";

const args = process.argv.slice(2);
const command = args[0];
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const options = { asOf: opt("as-of"), rawDir: opt("raw"), outDir: opt("out") };

if (command === "build") {
  const r = buildData(options);
  if (r.unmatched.length) {
    console.log(`\n📝 ${r.unmatched.length} righe in data/review/unmatched.json:`);
    for (const u of r.unmatched) console.log(`   [${u.reason}] ${u.detail} — ${u.raw}  (${u.source})`);
    console.log("   Aggiungi gli alias in data/catalog/aliases.json e lancia `npm run review:apply`.");
  }
} else if (command === "review") {
  reviewApply(options);
} else {
  console.error("Uso: tsx src/pipeline/cli.ts <build|review> [--as-of YYYY-MM-DD] [--raw DIR] [--out DIR]");
  process.exit(1);
}
