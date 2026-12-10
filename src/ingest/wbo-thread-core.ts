/**
 * Ingest incrementale del megathread WBO "Winning Combinations – Beyblade X" via endpoint JSON di Discourse.
 * Logica pura e testabile: rete, attese e orologio sono iniettati.
 *
 * Regole: concorrenza 1, pausa 1500 ms + jitter 0–500 ms, User-Agent identificabile,
 * stop immediato su 403 (nessun aggiramento), un solo rispetto di Retry-After su 429.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const DEFAULT_BASE = "https://worldbeyblade.org";
export const DEFAULT_TOPIC = 14286;
export const USER_AGENT = "bbx-meta-local-ingest/0.1 (Mecha Roster community; uso locale, 1 richiesta ogni ~2s)";
export const CHUNK = 20;

export interface ThreadState {
  topicId: number;
  seenPostIds: number[];
  highestPostNumber: number;
  lastRunAt: string;
  /** Gli ID dello stream ≤ floorPostId sono stati esclusi di proposito da --since-days. */
  floorPostId: number | null;
}

export interface StoredPost {
  postId: number;
  postNumber: number;
  createdAt: string;
  username: string;
  cooked: string;
  raw: string | null;
  url: string;
}

interface DiscoursePost {
  id: number;
  post_number: number;
  created_at: string;
  username: string;
  cooked: string;
  raw?: string;
}

export interface HttpResponse {
  status: number;
  retryAfter: string | null;
  body: unknown;
}

export interface Deps {
  fetchJson: (url: string) => Promise<HttpResponse>;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  random: () => number;
  log: (msg: string) => void;
}

export interface Options {
  dir: string;
  base?: string;
  topicId?: number;
  sinceDays?: number;
  maxRequests?: number;
  dryRun?: boolean;
  fromFile?: string;
}

export type Status = "ok" | "dry_run" | "limit_reached" | "rate_limited" | "blocked" | "not_found" | "error";

export interface Outcome {
  status: Status;
  requests: number;
  saved: number;
  missing: number;
  message: string;
}

// ---------- Stato e file ----------

export const statePath = (dir: string) => join(dir, "state.json");

export function loadState(dir: string): ThreadState | null {
  return existsSync(statePath(dir)) ? (JSON.parse(readFileSync(statePath(dir), "utf8")) as ThreadState) : null;
}

function saveState(dir: string, s: ThreadState) {
  mkdirSync(dir, { recursive: true });
  s.seenPostIds = [...new Set(s.seenPostIds)].sort((a, b) => a - b);
  writeFileSync(statePath(dir), JSON.stringify(s, null, 2) + "\n");
}

export function readStoredPosts(dir: string): StoredPost[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^posts-\d{4}-\d{2}\.jsonl$/.test(f))
    .sort()
    .flatMap((f) =>
      readFileSync(join(dir, f), "utf8")
        .split("\n")
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l) as StoredPost),
    );
}

function toStored(p: DiscoursePost, base: string, topicId: number): StoredPost {
  return {
    postId: p.id,
    postNumber: p.post_number,
    createdAt: p.created_at,
    username: p.username,
    cooked: p.cooked,
    raw: p.raw ?? null,
    url: `${base}/t/${topicId}/${p.post_number}`,
  };
}

/** Accoda i post nuovi nei file mensili. Restituisce quanti ne ha scritti. */
function appendPosts(dir: string, state: ThreadState, posts: StoredPost[]): number {
  const seen = new Set(state.seenPostIds);
  let written = 0;
  mkdirSync(dir, { recursive: true });
  for (const p of [...posts].sort((a, b) => a.postNumber - b.postNumber)) {
    if (seen.has(p.postId)) continue;
    appendFileSync(join(dir, `posts-${p.createdAt.slice(0, 7)}.jsonl`), JSON.stringify(p) + "\n");
    seen.add(p.postId);
    state.seenPostIds.push(p.postId);
    state.highestPostNumber = Math.max(state.highestPostNumber, p.postNumber);
    written++;
  }
  return written;
}

function postsFromBody(body: unknown): DiscoursePost[] {
  if (Array.isArray(body)) return body as DiscoursePost[];
  const ps = (body as { post_stream?: { posts?: DiscoursePost[] } })?.post_stream?.posts;
  return Array.isArray(ps) ? ps : [];
}

// ---------- --from-file ----------

/** Importa un JSON salvato dal browser (/t/14286.json, /t/14286/posts.json o un array di post). Nessuna rete. */
export function importFromFile(opts: Options, deps: Pick<Deps, "now" | "log">): Outcome {
  const base = opts.base ?? DEFAULT_BASE;
  const topicId = opts.topicId ?? DEFAULT_TOPIC;
  const body = JSON.parse(readFileSync(opts.fromFile!, "utf8"));
  const posts = postsFromBody(body).map((p) => toStored(p, base, topicId));
  const state = loadState(opts.dir) ?? { topicId, seenPostIds: [], highestPostNumber: 0, lastRunAt: "", floorPostId: null };
  const fresh = posts.filter((p) => !state.seenPostIds.includes(p.postId)).length;
  if (opts.dryRun) return { status: "dry_run", requests: 0, saved: 0, missing: fresh, message: `${posts.length} post nel file, ${fresh} nuovi (dry-run: nessuna scrittura).` };
  const saved = appendPosts(opts.dir, state, posts);
  state.lastRunAt = deps.now().toISOString();
  saveState(opts.dir, state);
  return { status: "ok", requests: 0, saved, missing: 0, message: `Importati ${saved} post nuovi da ${opts.fromFile} (${posts.length - saved} già presenti).` };
}

// ---------- Download incrementale ----------

const BLOCKED_MSG = (url: string) =>
  `403 su ${url}: il sito rifiuta la richiesta (probabilmente IP da datacenter o protezione WAF). ` +
  "Non insisto. Apri la pagina JSON nel tuo browser, salvala e importala con: npm run ingest:wbo-thread -- --from-file <percorso.json>";

export async function runIngest(opts: Options, deps: Deps): Promise<Outcome> {
  if (opts.fromFile) return importFromFile(opts, deps);

  const base = opts.base ?? DEFAULT_BASE;
  const topicId = opts.topicId ?? DEFAULT_TOPIC;
  const maxRequests = opts.maxRequests ?? 25;
  const prior = loadState(opts.dir);
  const sinceDays = opts.sinceDays ?? (prior ? undefined : 90);
  const state: ThreadState = prior ?? { topicId, seenPostIds: [], highestPostNumber: 0, lastRunAt: "", floorPostId: null };
  const threshold = sinceDays !== undefined ? new Date(deps.now().getTime() - sinceDays * 86400000).toISOString() : null;

  let requests = 0;
  let saved = 0;
  let retriedOn429 = false;

  const finish = (status: Status, missing: number, message: string): Outcome => {
    // Non creare uno state.json vuoto (es. 403 al primo run): il run successivo deve ripartire con --since-days 90.
    if (!opts.dryRun && (saved > 0 || prior)) {
      state.lastRunAt = deps.now().toISOString();
      saveState(opts.dir, state);
    }
    return { status, requests, saved, missing, message };
  };

  /** Una richiesta con pausa, limite e gestione 403/404/429. */
  const get = async (url: string): Promise<{ ok: true; body: unknown } | { ok: false; outcome: Status; message: string }> => {
    for (;;) {
      if (requests >= maxRequests) return { ok: false, outcome: "limit_reached", message: `Raggiunto --max-requests ${maxRequests}: stato salvato, rilancia per continuare.` };
      if (requests > 0) await deps.sleep(1500 + Math.floor(deps.random() * 500));
      requests++;
      const res = await deps.fetchJson(url);
      if (res.status === 200) return { ok: true, body: res.body };
      if (res.status === 403) return { ok: false, outcome: "blocked", message: BLOCKED_MSG(url) };
      if (res.status === 404) return { ok: false, outcome: "not_found", message: `404 su ${url}: il topic non esiste o il forum non espone gli endpoint JSON di Discourse.` };
      if (res.status === 429 && !retriedOn429) {
        retriedOn429 = true;
        const wait = retryAfterMs(res.retryAfter, deps.now());
        deps.log(`429: rispetto Retry-After e attendo ${Math.round(wait / 1000)} s (una sola volta).`);
        await deps.sleep(wait);
        continue;
      }
      if (res.status === 429) return { ok: false, outcome: "rate_limited", message: "429 ripetuto: salvo quanto scaricato finora ed esco. Riprova più tardi." };
      return { ok: false, outcome: "error", message: `HTTP ${res.status} su ${url}` };
    }
  };

  // 1. Topic: stream completo degli ID + primi post
  const topicUrl = `${base}/t/${topicId}.json`;
  const topic = await get(topicUrl);
  if (!topic.ok) return finish(topic.outcome, 0, topic.message);
  const stream = ((topic.body as { post_stream?: { stream?: number[] } }).post_stream?.stream ?? []).slice();
  const known = new Map<number, DiscoursePost>(postsFromBody(topic.body).map((p) => [p.id, p]));

  const seen = new Set(state.seenPostIds);
  const floor = threshold ? null : state.floorPostId;
  const missing = stream.filter((id) => !seen.has(id) && (floor === null || id > floor));

  if (opts.dryRun) {
    const needRequests = Math.ceil(missing.filter((id) => !known.has(id)).length / CHUNK);
    const capped = Math.min(needRequests, Math.max(0, maxRequests - requests));
    return finish(
      "dry_run",
      missing.length,
      `Dry-run: ${stream.length} post nel thread, ${missing.length} mancanti${threshold ? ` (si fermerà ai post più vecchi di ${sinceDays} giorni)` : ""}. ` +
        `Servirebbero fino a ${needRequests} chiamate a blocchi da ${CHUNK} (con il limite attuale: ${capped}). Nessun file scritto.`,
    );
  }

  // 2. Dal fondo (post più recenti) verso l'alto, a blocchi da 20
  let reachedThreshold = false;
  for (let end = missing.length; end > 0 && !reachedThreshold; end -= CHUNK) {
    const ids = missing.slice(Math.max(0, end - CHUNK), end);
    const toFetch = ids.filter((id) => !known.has(id));
    if (toFetch.length) {
      const url = `${base}/t/${topicId}/posts.json?${toFetch.map((id) => `post_ids[]=${id}`).join("&")}`;
      const r = await get(url);
      if (!r.ok) return finish(r.outcome, missing.length - saved, `${r.message} (salvati ${saved} post in questa esecuzione)`);
      for (const p of postsFromBody(r.body)) known.set(p.id, p);
    }
    const chunkPosts = ids.map((id) => known.get(id)).filter((p): p is DiscoursePost => Boolean(p));
    const keep = threshold ? chunkPosts.filter((p) => p.created_at >= threshold) : chunkPosts;
    if (threshold && keep.length < chunkPosts.length) {
      reachedThreshold = true;
      const older = chunkPosts.filter((p) => p.created_at < threshold).map((p) => p.id);
      state.floorPostId = Math.max(...older);
    }
    saved += appendPosts(opts.dir, state, keep.map((p) => toStored(p, base, topicId)));
  }
  if (threshold && !reachedThreshold) state.floorPostId = null;

  return finish("ok", 0, `Salvati ${saved} post nuovi con ${requests} richieste${reachedThreshold ? ` (fermato alla soglia di ${sinceDays} giorni)` : ""}.`);
}

export function retryAfterMs(header: string | null, now: Date): number {
  if (!header) return 30_000;
  const secs = Number(header);
  const ms = Number.isFinite(secs) ? secs * 1000 : Date.parse(header) - now.getTime();
  return Math.min(Math.max(ms, 1000), 300_000);
}
