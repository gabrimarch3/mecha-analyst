/** Test dell'ingest del megathread WBO con un finto forum Discourse in memoria: zero chiamate reali. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadState, readStoredPosts, runIngest, statePath, type Deps, type HttpResponse } from "../src/ingest/wbo-thread-core";
import { htmlToText } from "../src/pipeline/html-text";
import { parseWboThread, findDate, findPlayerCount } from "../src/pipeline/parse-wbo-thread";
import { catalog } from "./helpers";

const NOW = new Date("2026-12-10T12:00:00Z");
const DAY = 86400000;

/** Post i: pubblicato (N - i) giorni fa, così l'ultimo è di oggi. */
function makeForum(n = 60, opts: { failAt?: (url: string, call: number) => HttpResponse | null } = {}) {
  const posts = Array.from({ length: n }, (_, k) => {
    const id = 1000 + k + 1;
    return {
      id,
      post_number: k + 1,
      created_at: new Date(NOW.getTime() - (n - (k + 1)) * DAY).toISOString(),
      username: `user${k + 1}`,
      cooked: `<p>1st: a WizardRod 1-60H</p>`,
    };
  });
  const calls: string[] = [];
  const sleeps: number[] = [];
  const deps: Deps = {
    fetchJson: async (url) => {
      calls.push(url);
      const fail = opts.failAt?.(url, calls.length);
      if (fail) return fail;
      if (url.endsWith("/t/14286.json")) {
        return { status: 200, retryAfter: null, body: { post_stream: { stream: posts.map((p) => p.id), posts: posts.slice(0, 20) } } };
      }
      const ids = [...url.matchAll(/post_ids\[\]=(\d+)/g)].map((m) => Number(m[1]));
      expect(ids.length).toBeLessThanOrEqual(20);
      return { status: 200, retryAfter: null, body: { post_stream: { posts: posts.filter((p) => ids.includes(p.id)) } } };
    },
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    now: () => NOW,
    random: () => 0.5,
    log: () => {},
  };
  return { deps, calls, sleeps, posts };
}

const tmp = () => mkdtempSync(join(tmpdir(), "wbo-"));

describe("ingest:wbo-thread", () => {
  it("1. deduplica: un secondo run non riscrive né duplica i post", async () => {
    const dir = tmp();
    const f = makeForum(60);
    const first = await runIngest({ dir }, f.deps);
    expect(first).toMatchObject({ status: "ok", saved: 60, requests: 3 }); // topic + 2 blocchi (i primi 20 arrivano col topic)
    const second = await runIngest({ dir }, makeForum(60).deps);
    expect(second).toMatchObject({ status: "ok", saved: 0, requests: 1 });
    expect(readStoredPosts(dir)).toHaveLength(60);
    const state = loadState(dir)!;
    expect(state.seenPostIds).toHaveLength(60);
    expect(state.highestPostNumber).toBe(60);
    expect(state.topicId).toBe(14286);
  });

  it("rispetta la pausa 1500 ms + jitter tra le richieste", async () => {
    const f = makeForum(60);
    await runIngest({ dir: tmp() }, f.deps);
    expect(f.sleeps).toEqual([1750, 1750]);
  });

  it("2. --since-days: risale dal fondo e si ferma alla soglia; i run successivi non riscendono", async () => {
    const dir = tmp();
    const r = await runIngest({ dir, sinceDays: 10 }, makeForum(60).deps);
    expect(r).toMatchObject({ status: "ok", saved: 11, requests: 2 });
    const saved = readStoredPosts(dir).map((p) => p.postNumber);
    expect(Math.min(...saved)).toBe(50);
    expect(loadState(dir)!.floorPostId).toBe(1049);
    const again = await runIngest({ dir }, makeForum(60).deps);
    expect(again).toMatchObject({ saved: 0, requests: 1 });
  });

  it("primo run senza stato usa --since-days 90 di default", async () => {
    const dir = tmp();
    const r = await runIngest({ dir }, makeForum(120).deps);
    expect(r.saved).toBe(91); // dal giorno 0 al giorno 90 compresi
  });

  it("3a. 429: rispetta Retry-After una volta, poi salva lo stato parziale ed esce pulito", async () => {
    const dir = tmp();
    const f = makeForum(60, { failAt: (url, call) => (call >= 3 ? { status: 429, retryAfter: "7", body: null } : null) });
    const r = await runIngest({ dir }, f.deps);
    expect(r.status).toBe("rate_limited");
    expect(r.saved).toBe(20);
    expect(f.sleeps).toContain(7000);
    expect(loadState(dir)!.seenPostIds).toHaveLength(20);
  });

  it("3b. 403: si ferma subito, suggerisce --from-file e non crea uno stato vuoto", async () => {
    const dir = tmp();
    const f = makeForum(60, { failAt: () => ({ status: 403, retryAfter: null, body: null }) });
    const r = await runIngest({ dir }, f.deps);
    expect(r.status).toBe("blocked");
    expect(r.message).toContain("--from-file");
    expect(f.calls).toHaveLength(1);
    expect(existsSync(statePath(dir))).toBe(false);
  });

  it("--max-requests è un tetto rigido", async () => {
    const dir = tmp();
    const f = makeForum(60);
    const r = await runIngest({ dir, maxRequests: 2 }, f.deps);
    expect(r).toMatchObject({ status: "limit_reached", saved: 20, requests: 2 });
    expect(f.calls).toHaveLength(2);
  });

  it("--dry-run conta mancanti e chiamate senza scrivere nulla", async () => {
    const dir = tmp();
    const r = await runIngest({ dir, dryRun: true }, makeForum(60).deps);
    expect(r.status).toBe("dry_run");
    expect(r.missing).toBe(60);
    expect(r.message).toContain("fino a 2 chiamate");
    expect(existsSync(statePath(dir))).toBe(false);
    expect(readStoredPosts(dir)).toHaveLength(0);
  });

  it("4. --from-file importa il JSON salvato dal browser, senza rete e senza duplicati", async () => {
    const dir = tmp();
    const file = join(tmp(), "t-14286.json");
    const { posts } = makeForum(3);
    writeFileSync(file, JSON.stringify({ post_stream: { stream: posts.map((p) => p.id), posts } }));
    const noNet = { ...makeForum(0).deps, fetchJson: async () => { throw new Error("rete vietata"); } };
    expect(await runIngest({ dir, fromFile: file }, noNet)).toMatchObject({ status: "ok", saved: 3, requests: 0 });
    expect(await runIngest({ dir, fromFile: file }, noNet)).toMatchObject({ saved: 0 });
    expect(readStoredPosts(dir)).toHaveLength(3);
    expect(readFileSync(join(dir, "posts-2026-12.jsonl"), "utf8").trim().split("\n")).toHaveLength(3);
  });
});

describe("htmlToText", () => {
  it("preserva gli a capo di <br>, <p>, <li> e toglie citazioni e immagini", () => {
    const html =
      '<aside class="quote"><blockquote>1st: altro SharkScale 1-70LR</blockquote></aside>' +
      "<p>Event: Milano Cup<br>Player Count: 26</p><ul><li>1st: a WizardRod 1-60H</li><li>2nd: b SilverWolf 9-60FB</li></ul>" +
      '<p><img src="x.png" alt="combo">Grazie &amp; ciao</p>';
    expect(htmlToText(html)).toBe("Event: Milano Cup\nPlayer Count: 26\n• 1st: a WizardRod 1-60H\n• 2nd: b SilverWolf 9-60FB\n\nGrazie & ciao");
  });
});

describe("parseWboThread", () => {
  it("trasforma i post salvati in tornei con data, giocatori e combo", () => {
    const dir = tmp();
    const post = {
      postId: 555,
      postNumber: 10,
      createdAt: "2026-12-05T10:00:00.000Z",
      username: "organizer",
      cooked: "<p>Event: Torino Unranked Spin<br>Date: 12/1/2026<br>Type: 3on3 · Player Count: 26</p><p>1st: a WizardRod 1-60H SharkScale 1-70LR<br>2nd: b PegasusBlast W9-60LR</p>",
      raw: null,
      url: "https://worldbeyblade.org/t/14286/10",
    };
    const chatter = { ...post, postId: 556, postNumber: 11, cooked: "<p>Bel torneo, complimenti!</p>" };
    writeFileSync(join(dir, "posts-2026-12.jsonl"), [post, chatter].map((p) => JSON.stringify(p)).join("\n") + "\n");
    const { results, posts } = parseWboThread(catalog, dir);
    expect(posts).toBe(2);
    expect(results).toHaveLength(1);
    expect(results[0].tournament).toMatchObject({
      tournamentId: "wbo-555",
      name: "Torino Unranked Spin",
      date: "2026-12-01",
      playerCount: 26,
      ranked: false,
      format: "3on3",
      sourceUrl: "https://worldbeyblade.org/t/14286/10",
    });
    expect(results[0].entries.map((e) => [e.placement, e.combos.length])).toEqual([[1, 2], [2, 1]]);
  });

  it("riconosce i formati di data e il numero di giocatori", () => {
    expect(findDate("Event Date: 9/28/25")).toBe("2025-09-28");
    expect(findDate("Date: 25 Oct 2025")).toBe("2025-10-25");
    expect(findDate("August 15th, 2025 Tournament")).toBe("2025-08-15");
    expect(findPlayerCount("Single Elimination (Best of 3) Player Count: 34")).toBe(34);
    expect(findPlayerCount("Grazie ai 18 bladers!")).toBe(18);
    expect(findPlayerCount("1st place, 2nd place")).toBe(0);
  });
});
