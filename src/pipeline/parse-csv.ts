/**
 * Parser dei CSV in data/raw/*.csv (es. esportati da un foglio di calcolo).
 * Una riga = una combo. Le righe con stesso tournamentId + placement + player
 * formano una sola entry (un giocatore a podio).
 *
 * Colonne: tournamentId,name,date,ranked,stadium,playerCount,format,sourceUrl,
 *          placement,player,blade,ratchet,bit,lockChip,mainBlade,assistBlade
 * Per le CX lasciare vuota "blade" e compilare lockChip/mainBlade(/assistBlade).
 */
import type { Build, Placement, PodiumEntry, Tournament, UnmatchedRecord } from "../schema/types";
import { comboKey } from "../lib/build";
import { Catalog, normKey } from "./catalog";
import { validateTournament } from "./parse-post";

export function parseCsvText(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const slug = (s: string) => normKey(s) || "anon";

export function parseCsv(catalog: Catalog, text: string, source: string): { tournaments: Tournament[]; entries: PodiumEntry[]; unmatched: UnmatchedRecord[] } {
  const rows = parseCsvText(text);
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const unmatched: UnmatchedRecord[] = [];
  if (!rows.length) return { tournaments: [], entries: [], unmatched };
  const header = rows[0].map((h) => h.trim());
  const col = (r: string[], name: string) => (r[header.indexOf(name)] ?? "").trim();

  const tournaments = new Map<string, Tournament>();
  const entries = new Map<string, PodiumEntry>();
  const badTournaments = new Set<string>();

  rows.slice(1).forEach((r, i) => {
    const raw = lines[i + 1] ?? r.join(",");
    const meta: Record<string, string> = {};
    for (const k of ["tournamentId", "name", "date", "ranked", "stadium", "playerCount", "format", "sourceUrl"]) meta[k] = col(r, k);
    const tid = meta.tournamentId || null;

    if (!tid || !tournaments.has(tid)) {
      if (tid && badTournaments.has(tid)) return;
      const v = validateTournament(meta);
      if ("error" in v) {
        if (tid) badTournaments.add(tid);
        unmatched.push({ tournamentId: tid, entryId: null, raw, reason: "invalid_tournament", detail: v.error, source });
        return;
      }
      tournaments.set(v.tournament.tournamentId, v.tournament);
    }
    const t = tournaments.get(tid!)!;

    const placement = Number(col(r, "placement"));
    if (![1, 2, 3].includes(placement)) {
      unmatched.push({ tournamentId: t.tournamentId, entryId: null, raw, reason: "no_placement", detail: `placement deve essere 1, 2 o 3: "${col(r, "placement")}"`, source });
      return;
    }
    const player = col(r, "player") || null;
    const entryId = `${t.tournamentId}#p${placement}-${slug(player ?? `riga${i + 1}`)}`;

    const fail = (reason: UnmatchedRecord["reason"], detail: string) => unmatched.push({ tournamentId: t.tournamentId, entryId, raw, reason, detail, source });

    const ratchetRaw = col(r, "ratchet");
    const rm = /^\s*(\d{1,2})\s*-\s*(\d{2})\s*$/.exec(ratchetRaw);
    if (!rm) return fail("unknown_ratchet", ratchetRaw || "(vuoto)");
    const ratchet = catalog.resolveRatchet(rm[1], rm[2]);
    if (!ratchet.ok) return fail(ratchet.reason, ratchet.detail);
    const bit = catalog.resolveBitToken(col(r, "bit"));
    if (!bit.ok) return fail(bit.reason, bit.detail);

    let build: Build;
    const lockRaw = col(r, "lockChip");
    const mainRaw = col(r, "mainBlade");
    if (lockRaw || mainRaw) {
      const lockChip = catalog.lockChips.get(normKey(lockRaw));
      const mainBlade = catalog.mainBlades.get(normKey(mainRaw));
      if (!lockChip || !mainBlade) return fail("unknown_blade", `CX: lockChip "${lockRaw}" / mainBlade "${mainRaw}"`);
      const assistRaw = col(r, "assistBlade");
      let assistBlade: string | null = null;
      if (assistRaw) {
        const a = catalog.resolveAssist(assistRaw);
        if (!a.ok) return fail(a.reason, a.detail);
        assistBlade = a.value;
      }
      build = { kind: "cx", generation: "CX", lockChip, mainBlade, assistBlade, ratchet: ratchet.value, bit: bit.value };
    } else {
      const bladeRaw = col(r, "blade");
      const blade = catalog.blades.get(normKey(bladeRaw));
      if (!blade) {
        const k = normKey(bladeRaw);
        if (catalog.lockChips.has(k) || catalog.mainBlades.has(k)) return fail("ambiguous_blade", `"${bladeRaw}" è solo una parte CX`);
        return fail("unknown_blade", bladeRaw || "(vuoto)");
      }
      build = { kind: "standard", generation: blade.generation, blade: blade.name, ratchet: ratchet.value, bit: bit.value };
    }

    if (!entries.has(entryId)) entries.set(entryId, { tournamentId: t.tournamentId, entryId, placement: placement as Placement, player, combos: [] });
    const entry = entries.get(entryId)!;
    if (!entry.combos.some((c) => comboKey(c) === comboKey(build))) entry.combos.push(build);
  });

  return { tournaments: [...tournaments.values()], entries: [...entries.values()], unmatched };
}
