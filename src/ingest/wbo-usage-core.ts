/**
 * Legge la pagina "Winning Combo Usage - X Format" di WBO Leagues SALVATA DAL BROWSER
 * (https://leagues.worldbeyblade.org/winning-combos/x) ed estrae la classifica completa.
 *
 * La pagina è un'app Nuxt: oltre alle 100 righe visibili contiene il payload completo
 * (<script id="__NUXT_DATA__">, formato "devalue") con tutte le combo, le parti e il catalogo WBO.
 * Nessuna rete: si lavora solo sul file salvato.
 */
import type { Generation } from "../schema/types";

export const USAGE_SCHEMA_VERSION = 1;

export type UsagePartType = "blade" | "ratchet" | "bit" | "lockChip" | "overBlade" | "assistBlade";

export interface UsageCombo {
  /** Come la scrive la WBO, es. "WizardRod 1-60H" o "EmperorBlast H9-60K". */
  combo: string;
  parts: Partial<Record<UsagePartType, string>>;
  /** Nome leggibile della blade (alias WBO con spazi, es. "Wizard Rod"). */
  bladeDisplay: string | null;
  generation: Generation | null;
  usage: number;
  events: number;
  players: number;
}

export interface UsageSnapshot {
  schemaVersion: number;
  source: string;
  capturedOn: string; // YYYY-MM-DD
  /** Filtri attivi sulla pagina salvata ({} = tutti i tornei di sempre). */
  filters: Record<string, unknown>;
  totals: { usages: number; uniqueCombos: number; bladers: number };
  combos: UsageCombo[];
}

// ---------- devalue (formato del payload Nuxt) ----------

const SPECIAL: Record<number, unknown> = { [-1]: undefined, [-2]: undefined, [-3]: NaN, [-4]: Infinity, [-5]: -Infinity, [-6]: -0 };
const WRAPPERS = new Set(["Reactive", "ShallowReactive", "Ref", "ShallowRef"]);

export function unflatten(arr: unknown[]): unknown {
  const done = new Map<number, unknown>();
  const hydrate = (i: number): unknown => {
    if (i < 0) return SPECIAL[i];
    if (done.has(i)) return done.get(i);
    const v = arr[i];
    if (v === null || typeof v !== "object") {
      done.set(i, v);
      return v;
    }
    if (Array.isArray(v)) {
      if (typeof v[0] === "string") {
        const tag = v[0];
        if (WRAPPERS.has(tag)) {
          const r = hydrate(v[1] as number);
          done.set(i, r);
          return r;
        }
        if (tag === "EmptyRef" || tag === "EmptyShallowRef") return undefined;
        if (tag === "Date") return v[1];
        if (tag === "Set") return (v.slice(1) as number[]).map(hydrate);
        if (tag === "Map") {
          const out: Record<string, unknown> = {};
          for (let k = 1; k < v.length; k += 2) out[String(hydrate(v[k] as number))] = hydrate(v[k + 1] as number);
          return out;
        }
        if (tag === "null") {
          const out: Record<string, unknown> = {};
          for (let k = 1; k < v.length; k += 2) out[String(v[k])] = hydrate(v[k + 1] as number);
          return out;
        }
        return v[1] !== undefined && typeof v[1] === "number" ? hydrate(v[1]) : null;
      }
      const out: unknown[] = [];
      done.set(i, out);
      for (const x of v) out.push(typeof x === "number" ? hydrate(x) : x);
      return out;
    }
    const out: Record<string, unknown> = {};
    done.set(i, out);
    for (const [k, x] of Object.entries(v as Record<string, number>)) out[k] = hydrate(x);
    return out;
  };
  return hydrate(0);
}

export class NotUsagePageError extends Error {}

/** Estrae lo snapshot dall'HTML salvato. */
export function parseUsageHtml(html: string, capturedOn: string): UsageSnapshot {
  if (/<title>\s*Just a moment/i.test(html) || /challenge-platform/.test(html) && !/__NUXT_DATA__/.test(html)) {
    throw new NotUsagePageError(
      "Il file è la pagina di attesa di Cloudflare, non la classifica: riapri la pagina, aspetta di vedere la tabella e salva di nuovo (\"Pagina web, completa\").",
    );
  }
  const m = /<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new NotUsagePageError("Nel file non c'è il payload __NUXT_DATA__: è davvero la pagina Winning Combo Usage di WBO Leagues?");
  const root = unflatten(JSON.parse(m[1])) as { data?: Record<string, unknown> };
  const data = root.data ?? {};
  const usageKey = Object.keys(data).find((k) => k.startsWith("winning-combos-usage-"));
  if (!usageKey) throw new NotUsagePageError("Nel payload non c'è la classifica delle combo (winning-combos-usage).");

  const usage = data[usageKey] as {
    Combos: { ComboString: string; Parts: { PartType: string; PartName: string }[]; UsageCount: number; EventCount: number; PlayerCount: number; BladeID?: number }[];
    TotalUsages: number;
    TotalUniqueCombos: number;
    TotalBladers: number;
  };

  // Catalogo WBO: generazione e nome leggibile delle blade
  const catalog = (data["parts-x-catalog"] ?? {}) as { Blades?: { ID: number; Name: string; System: string; Aliases?: string[] | null }[] };
  const blades = new Map((catalog.Blades ?? []).map((b) => [b.ID, b]));
  const gen = (system: string | undefined): Generation | null => {
    const s = (system ?? "").toUpperCase();
    return s.startsWith("CX") ? "CX" : s.startsWith("UX") ? "UX" : s.startsWith("BX") ? "BX" : null;
  };

  let filters: Record<string, unknown> = {};
  const filterJson = usageKey.slice(usageKey.lastIndexOf("-{") + 1);
  try {
    filters = JSON.parse(filterJson);
  } catch {
    filters = { raw: filterJson };
  }

  const combos: UsageCombo[] = usage.Combos.map((c) => {
    const parts: UsageCombo["parts"] = {};
    for (const p of c.Parts) parts[p.PartType as UsagePartType] = p.PartName;
    const b = c.BladeID !== undefined ? blades.get(c.BladeID) : undefined;
    const alias = b?.Aliases?.find((a) => /\s/.test(a) && a.replace(/\s/g, "").toLowerCase() === b.Name.toLowerCase());
    return {
      combo: c.ComboString,
      parts,
      bladeDisplay: alias ?? (parts.blade ? parts.blade.replace(/(?<=[a-z])(?=[A-Z])/g, " ") : null),
      generation: parts.lockChip ? "CX" : gen(b?.System),
      usage: c.UsageCount,
      events: c.EventCount,
      players: c.PlayerCount,
    };
  });

  return {
    schemaVersion: USAGE_SCHEMA_VERSION,
    source: "https://leagues.worldbeyblade.org/winning-combos/x",
    capturedOn,
    filters,
    totals: { usages: usage.TotalUsages, uniqueCombos: usage.TotalUniqueCombos, bladers: usage.TotalBladers },
    combos,
  };
}
