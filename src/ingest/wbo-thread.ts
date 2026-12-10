/**
 * npm run ingest:wbo-thread [-- --since-days 90] [--max-requests 25] [--dry-run] [--from-file <path>]
 *
 * SOLO IN LOCALE: si rifiuta di girare in CI o nel container di Dokploy.
 * Salva i post grezzi in data/raw/wbo-thread/ (JSONL mensili + state.json); build:data li legge senza rete.
 */
import { DEFAULT_BASE, DEFAULT_TOPIC, USER_AGENT, runIngest, type Deps, type Outcome } from "./wbo-thread-core";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (process.env.CI || process.env.MECHA_RUNTIME === "container") {
  console.error("⛔ ingest:wbo-thread va eseguito solo in locale (rilevato CI o container di deploy).");
  process.exit(2);
}

const deps: Deps = {
  fetchJson: async (url) => {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
    let body: unknown = null;
    if (res.ok) body = await res.json();
    return { status: res.status, retryAfter: res.headers.get("retry-after"), body };
  },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  random: Math.random,
  log: (m) => console.log(m),
};

const EXIT: Record<Outcome["status"], number> = { ok: 0, dry_run: 0, limit_reached: 0, rate_limited: 0, blocked: 3, not_found: 4, error: 1 };

runIngest(
  {
    dir: opt("dir") ?? "data/raw/wbo-thread",
    base: opt("base") ?? DEFAULT_BASE,
    topicId: Number(opt("topic") ?? DEFAULT_TOPIC),
    sinceDays: opt("since-days") ? Number(opt("since-days")) : undefined,
    maxRequests: Number(opt("max-requests") ?? 25),
    dryRun: flag("dry-run"),
    fromFile: opt("from-file"),
  },
  deps,
)
  .then((o) => {
    const icon = o.status === "blocked" || o.status === "not_found" || o.status === "error" ? "⛔" : o.status === "ok" ? "✅" : "ℹ️";
    console.log(`${icon} ${o.message}\n   richieste: ${o.requests} · salvati: ${o.saved}`);
    process.exit(EXIT[o.status]);
  })
  .catch((e) => {
    console.error(`⛔ Errore di rete o formato: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
