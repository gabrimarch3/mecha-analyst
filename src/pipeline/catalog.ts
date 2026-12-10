/**
 * Catalogo parti + alias e funzioni di normalizzazione.
 *
 * Regola d'oro (human-in-the-loop): normalizziamo SOLO maiuscole, spazi, trattini,
 * punteggiatura e alias espliciti di aliases.json. Tutto il resto finisce in
 * data/review/unmatched.json, senza indovinare.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AliasesCatalog, CatalogBlade, PartsCatalog, UnmatchedReason } from "../schema/types";

export type Resolved<T> = { ok: true; value: T } | { ok: false; reason: UnmatchedReason; detail: string };

/** "Wizard-Rod", "wizard rod", "WizardRod" → "wizardrod". */
export function normKey(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export class Catalog {
  readonly blades = new Map<string, CatalogBlade>();
  readonly bits = new Map<string, string>(); // nomi completi
  readonly bitAbbr = new Map<string, string>(); // abbreviazioni/alias
  readonly ratchets = new Map<string, string>();
  readonly lockChips = new Map<string, string>();
  readonly mainBlades = new Map<string, string>();
  readonly assistBlades = new Map<string, string>();
  /** lockChip+mainBlade concatenati (es. "pegasusblast"). */
  readonly cxBlades = new Map<string, { lockChip: string; mainBlade: string }>();
  readonly bitNamesByLength: [string, string][];

  constructor(parts: PartsCatalog, aliases: AliasesCatalog) {
    for (const b of parts.blades) this.blades.set(normKey(b.name), b);
    for (const [alias, canonical] of Object.entries(aliases.blades ?? {})) {
      const target = this.blades.get(normKey(canonical));
      if (!target) throw new Error(`aliases.json: blade "${canonical}" non esiste in parts.json`);
      this.blades.set(normKey(alias), target);
    }

    for (const bit of parts.bits) this.bits.set(normKey(bit), bit);
    for (const [alias, canonical] of Object.entries(aliases.bits ?? {})) {
      if (!parts.bits.includes(canonical)) throw new Error(`aliases.json: bit "${canonical}" non esiste in parts.json`);
      this.bitAbbr.set(normKey(alias), canonical);
    }
    this.bitNamesByLength = [...this.bits.entries()].sort((a, b) => b[0].length - a[0].length);

    for (const r of parts.ratchets) this.ratchets.set(r, r);
    for (const [alias, canonical] of Object.entries(aliases.ratchets ?? {})) this.ratchets.set(alias, canonical);

    const fill = (map: Map<string, string>, names: string[], extra: Record<string, string> | undefined, label: string) => {
      for (const n of names) map.set(normKey(n), n);
      for (const [alias, canonical] of Object.entries(extra ?? {})) {
        if (!names.includes(canonical)) throw new Error(`aliases.json: ${label} "${canonical}" non esiste in parts.json`);
        map.set(normKey(alias), canonical);
      }
    };
    fill(this.lockChips, parts.cx.lockChips, aliases.lockChips, "lockChip");
    fill(this.mainBlades, parts.cx.mainBlades, aliases.mainBlades, "mainBlade");
    fill(this.assistBlades, parts.cx.assistBlades, aliases.assistBlades, "assistBlade");

    for (const [lk, lockChip] of this.lockChips) {
      for (const [mk, mainBlade] of this.mainBlades) this.cxBlades.set(lk + mk, { lockChip, mainBlade });
    }
  }

  static load(dir = "data/catalog"): Catalog {
    const parts = JSON.parse(readFileSync(join(dir, "parts.json"), "utf8")) as PartsCatalog;
    const aliases = JSON.parse(readFileSync(join(dir, "aliases.json"), "utf8")) as AliasesCatalog;
    return new Catalog(parts, aliases);
  }

  resolveRatchet(top: string, height: string): Resolved<string> {
    const raw = `${Number(top)}-${height}`;
    const hit = this.ratchets.get(raw);
    return hit ? { ok: true, value: hit } : { ok: false, reason: "unknown_ratchet", detail: raw };
  }

  /** Bit scritta come campo singolo (CSV): nome completo o alias. */
  resolveBitToken(token: string): Resolved<string> {
    const key = normKey(token);
    const hit = this.bits.get(key) ?? this.bitAbbr.get(key);
    return hit ? { ok: true, value: hit } : { ok: false, reason: "unknown_bit", detail: token.trim() };
  }

  /** Bit nel testo libero subito dopo il ratchet ("Hexa (First Stage)", "LR", "Low Rush"). */
  resolveBitAfter(after: string): Resolved<{ bit: string; length: number }> {
    const snippet = after.slice(0, 32);
    const compact = normKey(snippet);
    for (const [key, name] of this.bitNamesByLength) {
      if (compact.startsWith(key)) return { ok: true, value: { bit: name, length: matchedLength(snippet, key) } };
    }
    const m = /^\s?([A-Za-z]{1,3})(?![A-Za-z])/.exec(snippet);
    if (m) {
      const hit = this.bitAbbr.get(normKey(m[1]));
      if (hit) return { ok: true, value: { bit: hit, length: m[0].length } };
      return { ok: false, reason: "unknown_bit", detail: m[1] };
    }
    const word = /^\s?([^\s,;•]+)/.exec(snippet)?.[1] ?? "";
    return { ok: false, reason: "unknown_bit", detail: word || "(vuoto)" };
  }

  resolveAssist(token: string): Resolved<string> {
    const hit = this.assistBlades.get(normKey(token));
    return hit ? { ok: true, value: hit } : { ok: false, reason: "unknown_assist", detail: token };
  }
}

/** Quanti caratteri del testo originale coprono una chiave normalizzata. */
function matchedLength(text: string, key: string): number {
  let seen = 0;
  for (let i = 0; i < text.length; i++) {
    if (/[a-z0-9]/i.test(text[i])) seen++;
    if (seen === key.length) return i + 1;
  }
  return text.length;
}
