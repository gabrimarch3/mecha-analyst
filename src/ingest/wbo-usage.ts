/**
 * npm run ingest:wbo-usage [-- --pages 3]
 *
 * Adapter OPZIONALE: scarica le ultime pagine del thread WBO "Winning Combinations"
 * e le salva come snapshot GREZZO separato in data/raw-wbo/<data>/.
 * Non viene mai mescolato ai tornei di data/raw: serve solo come materiale da cui
 * copiare a mano i post (con i metadati del torneo) dentro data/raw/.
 *
 * Regole: niente browser headless, cache su disco (7 giorni), almeno 5 s tra le richieste,
 * user-agent onesto. Se il sito risponde 403/429 ci fermiamo: non aggiriamo i blocchi.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as cheerio from "cheerio";
import { todayRome } from "../pipeline/build-data";

const THREAD = process.env.WBO_THREAD_URL ?? "https://worldbeyblade.org/Thread-Winning-Combinations-at-WBO-Organized-Events-Beyblade-X-BBX";
const CACHE_DIR = "data/cache/wbo";
const CACHE_TTL_MS = 7 * 24 * 3600 * 1000;
const MIN_DELAY_MS = 5000;
const USER_AGENT = "MechaAnalyst/2.0 (tracker community Mecha Roster; lettura settimanale manuale)";

let lastRequest = 0;

class BlockedError extends Error {}

async function fetchCached(url: string): Promise<string> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const file = join(CACHE_DIR, createHash("sha1").update(url).digest("hex") + ".html");
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < CACHE_TTL_MS) return readFileSync(file, "utf8");

  const wait = lastRequest + MIN_DELAY_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();

  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "text/html" } });
  if (res.status === 403 || res.status === 429) {
    throw new BlockedError(`${url} ha risposto ${res.status}: il sito non accetta richieste automatiche. Copia i post a mano in data/raw/.`);
  }
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const html = await res.text();
  writeFileSync(file, html);
  return html;
}

function extractPosts(html: string, page: number) {
  const $ = cheerio.load(html);
  const posts: { pid: string; page: number; postedAt: string; text: string }[] = [];
  $("div.post_body, [id^=pid_]").each((_, el) => {
    const body = $(el);
    const pid = (body.attr("id") ?? "").replace("pid_", "");
    if (!pid || posts.some((p) => p.pid === pid)) return;
    const container = body.closest(".post");
    const dateEl = container.find(".post_date").first();
    const postedAt = (dateEl.find("[title]").attr("title") ?? dateEl.text()).replace(/\s+/g, " ").trim();
    body.find("blockquote").remove();
    posts.push({ pid, page, postedAt, text: body.text().replace(/\n{3,}/g, "\n\n").trim() });
  });
  return posts;
}

async function main() {
  const i = process.argv.indexOf("--pages");
  const pages = i > 0 ? Number(process.argv[i + 1]) : 3;
  const first = await fetchCached(THREAD);
  const last = Math.max(1, ...[...first.matchAll(/[?&]page=(\d+)/g)].map((m) => Number(m[1])));
  const all = [];
  for (let p = last; p > Math.max(0, last - pages); p--) all.push(...extractPosts(await fetchCached(`${THREAD}?page=${p}`), p));

  const outDir = join("data/raw-wbo", todayRome());
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "posts.json"), JSON.stringify({ source: THREAD, fetchedAt: new Date().toISOString(), pages: { from: last - pages + 1, to: last }, posts: all }, null, 2));
  console.log(`✅ ${all.length} post salvati in ${outDir}/posts.json (snapshot grezzo, non incluso in build:data).`);
}

main().catch((e) => {
  console.error(e instanceof BlockedError ? `⛔ ${e.message}` : e);
  process.exit(e instanceof BlockedError ? 2 : 1);
});
