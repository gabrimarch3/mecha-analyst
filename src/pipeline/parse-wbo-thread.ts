/**
 * Post grezzi del megathread WBO (data/raw/wbo-thread/*.jsonl) → tornei + entry.
 * Nessuna rete: legge solo i file salvati da `npm run ingest:wbo-thread`.
 *
 * I post del forum non hanno metadati strutturati, quindi li ricaviamo dal testo con regole prudenti:
 *  - data: una data esplicita nel post, altrimenti la data di pubblicazione del post;
 *  - giocatori: "Player Count: 26", "26 players"… altrimenti 0 = sconosciuto (peso minimo, escluso dai filtri "giocatori minimi");
 *  - ranked: falso solo se il post dice "unranked";
 *  - stadio: "Non indicato".
 */
import type { Tournament, UnmatchedRecord } from "../schema/types";
import { readStoredPosts, type StoredPost } from "../ingest/wbo-thread-core";
import type { Catalog } from "./catalog";
import { htmlToText } from "./html-text";
import { parseBody, type ParseResult } from "./parse-post";

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const iso = (y: number, m: number, d: number) => {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/** Prima data esplicita nel testo (MM/DD/YYYY, YYYY-MM-DD, "Month D, YYYY", "D Mon YYYY"). */
export function findDate(text: string): string | null {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(text);
  if (m) return iso(+m[3], +m[1], +m[2]);
  m = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(text);
  if (m) return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?,?\s+(\d{4})\b/i.exec(text);
  if (m) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  return null;
}

export function findPlayerCount(text: string): number {
  const m =
    /(?:player\s*count|participants|# of players|players|bladers|entrants)\s*[:\-]?\s*(\d{1,3})\b/i.exec(text) ??
    /\b(\d{1,3})\s*(?:players|bladers|participants|entrants)\b/i.exec(text);
  const n = m ? Number(m[1]) : 0;
  return n >= 2 && n <= 512 ? n : 0;
}

function findName(text: string, post: StoredPost): string {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const labeled = lines.map((l) => /^(?:event(?:\s*name)?|tournament(?:\s*name)?|torneo)\s*[:\-–]\s*(.+)$/i.exec(l)?.[1]).find(Boolean);
  const pick = labeled ?? lines.find((l) => l.length <= 90 && !/^https?:\/\//.test(l) && !/\d-\d{2}/.test(l));
  return (pick ?? `WBO post #${post.postNumber}`).replace(/https?:\/\/\S+/g, "").trim() || `WBO post #${post.postNumber}`;
}

export function postToTournament(post: StoredPost, text: string): Tournament {
  const published = post.createdAt.slice(0, 10);
  const explicit = findDate(text);
  // Una data "esplicita" successiva alla pubblicazione è quasi sempre un errore di lettura: usiamo la pubblicazione.
  const date = explicit && explicit <= published ? explicit : published;
  return {
    tournamentId: `wbo-${post.postId}`,
    name: findName(text, post),
    date,
    ranked: !/\bunranked\b/i.test(text),
    stadium: "Non indicato",
    playerCount: findPlayerCount(text),
    sourceUrl: post.url,
    ...(/3\s*on\s*3/i.test(text) ? { format: "3on3" } : {}),
  };
}

export function parseWboThread(catalog: Catalog, dir: string): { results: ParseResult[]; posts: number } {
  const posts = readStoredPosts(dir);
  const results: ParseResult[] = [];
  for (const post of posts) {
    const text = htmlToText(post.cooked || post.raw || "");
    if (!/\d-\d{2}/.test(text)) continue; // nessun ratchet: commento o domanda, non un risultato
    const t = postToTournament(post, text);
    const r = parseBody(catalog, t, text, `wbo-thread #${post.postNumber}`);
    if (r.entries.length || r.unmatched.length) results.push(r);
  }
  return { results, posts: posts.length };
}

export type { UnmatchedRecord };
