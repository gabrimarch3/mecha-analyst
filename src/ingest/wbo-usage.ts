/**
 * npm run ingest:wbo-usage -- --from-file <pagina salvata .htm/.html> [--date YYYY-MM-DD] [--dry-run]
 *
 * Importa la pagina WBO Leagues "Winning Combo Usage - X Format" salvata dal tuo browser
 * (Chrome: Ctrl/Cmd+S → "Pagina web, completa"). Nessuna rete.
 * Salva lo snapshot in data/raw/wbo-usage/<data>.json: il bot confronta gli snapshot settimana per settimana.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { todayRome } from "../pipeline/build-data";
import { NotUsagePageError, parseUsageHtml } from "./wbo-usage-core";

const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const file = opt("from-file");
const date = opt("date") ?? todayRome();
const dir = opt("dir") ?? "data/raw/wbo-usage";

if (!file || !existsSync(file)) {
  console.error("Uso: npm run ingest:wbo-usage -- --from-file <pagina salvata> [--date YYYY-MM-DD] [--dry-run]");
  process.exit(1);
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
  console.error(`--date non valida: ${date}`);
  process.exit(1);
}

try {
  const snap = parseUsageHtml(readFileSync(file, "utf8"), date);
  const filtered = Object.keys(snap.filters).length > 0;
  const out = join(dir, `${date}${filtered ? "-filtrato" : ""}.json`);
  const top = snap.combos.slice(0, 3).map((c) => `${c.combo} (${c.usage})`).join(", ");
  console.log(`📊 ${snap.totals.uniqueCombos} combo, ${snap.totals.usages} utilizzi, ${snap.totals.bladers} bladers. Top: ${top}`);
  if (filtered) console.log(`ℹ️  La pagina aveva dei filtri attivi (${JSON.stringify(snap.filters)}): salvo a parte, il confronto settimanale usa solo le pagine senza filtri.`);
  if (args.includes("--dry-run")) {
    console.log(`Dry-run: scriverei ${out}${existsSync(out) ? " (sovrascrivendo lo snapshot dello stesso giorno)" : ""}.`);
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(out, JSON.stringify(snap, null, 1) + "\n");
    console.log(`✅ Salvato ${out}. Ora: npm run build:data, poi git add ${dir} && git commit -m "WBO ${date}" && git push`);
  }
} catch (e) {
  console.error(`⛔ ${e instanceof NotUsagePageError ? e.message : e}`);
  process.exit(e instanceof NotUsagePageError ? 3 : 1);
}
