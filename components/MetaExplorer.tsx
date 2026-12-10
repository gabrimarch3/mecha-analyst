"use client";

import { useMemo, useState } from "react";
import { PART_TYPES, viewKey, type Aggregates, type ComboRow, type Generation, type PartRow, type PartType } from "../src/schema/types";

const PART_LABELS: Record<PartType, string> = {
  blade: "Blade",
  ratchet: "Ratchet",
  bit: "Bit",
  lockChip: "Lock chip",
  mainBlade: "Main blade",
  assistBlade: "Assist blade",
};

type SortKey = "name" | "presences" | "tournaments" | "share" | "score" | "deltaScore";

const GEN_STYLE: Record<Generation, string> = {
  BX: "bg-sky-500/15 text-sky-300 ring-sky-500/30",
  UX: "bg-violet-500/15 text-violet-300 ring-violet-500/30",
  CX: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
};

function Badge({ gen }: { gen: Generation | null }) {
  if (!gen) return <span className="text-zinc-600">—</span>;
  return <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ring-1 ${GEN_STYLE[gen]}`}>{gen}</span>;
}

function Delta({ row }: { row: { isNew: boolean; deltaScore: number; deltaPresences: number } }) {
  if (row.isNew) return <span className="text-emerald-400">nuova</span>;
  const cls = row.deltaScore > 0 ? "text-emerald-400" : row.deltaScore < 0 ? "text-rose-400" : "text-zinc-500";
  const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
  return (
    <span className={cls}>
      {sign(row.deltaScore)} <span className="text-xs text-zinc-500">({sign(row.deltaPresences)} podi)</span>
    </span>
  );
}

function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-zinc-400">
      {label}
      <select
        className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-100"
        value={String(value)}
        onChange={(e) => {
          const opt = options.find((o) => String(o.value) === e.target.value);
          if (opt) onChange(opt.value);
        }}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Th({ k, label, sort, setSort, align = "right" }: { k: SortKey; label: string; sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void; align?: "left" | "right" }) {
  const active = sort.key === k;
  return (
    <th className={`cursor-pointer select-none px-3 py-2 font-medium ${align === "left" ? "text-left" : "text-right"} ${active ? "text-orange-300" : "text-zinc-400"}`} onClick={() => setSort({ key: k, dir: active ? (sort.dir === 1 ? -1 : 1) : k === "name" ? 1 : -1 })}>
      {label}
      {active ? (sort.dir === -1 ? " ↓" : " ↑") : ""}
    </th>
  );
}

function sortRows<T extends ComboRow | PartRow>(rows: T[], sort: { key: SortKey; dir: 1 | -1 }, name: (r: T) => string): T[] {
  return [...rows].sort((a, b) => {
    if (sort.key === "name") return sort.dir * name(a).localeCompare(name(b));
    return sort.dir * ((a[sort.key] as number) - (b[sort.key] as number)) || name(a).localeCompare(name(b));
  });
}

export function MetaExplorer({ agg }: { agg: Aggregates }) {
  const [window, setWindow] = useState(30);
  const [rankedOnly, setRankedOnly] = useState(false);
  const [stadium, setStadium] = useState("all");
  const [minPlayers, setMinPlayers] = useState(0);
  const [tab, setTab] = useState<"combo" | "parti">("combo");
  const [partType, setPartType] = useState<PartType>("blade");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "score", dir: -1 });

  const view = agg.views[viewKey(window, rankedOnly, stadium, minPlayers)];
  const combos = useMemo(() => (view ? sortRows(view.combos, sort, (r) => r.label) : []), [view, sort]);
  const parts = useMemo(() => (view ? sortRows(view.parts[partType], sort, (r) => r.name) : []), [view, sort, partType]);

  const sources = (ids: string[]) =>
    ids.slice(0, 3).map((id) => {
      const t = agg.tournaments[id];
      return t ? (
        <a key={id} href={t.sourceUrl} target="_blank" rel="noreferrer" className="block truncate text-xs text-sky-400 hover:underline" title={`${t.name} · ${t.date} · ${t.playerCount} giocatori`}>
          {t.name}
        </a>
      ) : null;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Select label="Finestra" value={window} onChange={setWindow} options={agg.windows.map((w) => ({ value: w, label: `${w} giorni` }))} />
        <Select label="Tornei" value={rankedOnly ? "ranked" : "all"} onChange={(v) => setRankedOnly(v === "ranked")} options={[{ value: "all", label: "Tutti" }, { value: "ranked", label: "Solo ranked" }]} />
        <Select label="Stadio" value={stadium} onChange={setStadium} options={[{ value: "all", label: "Tutti" }, ...agg.stadiums.map((s) => ({ value: s, label: s }))]} />
        <Select label="Giocatori minimi" value={minPlayers} onChange={setMinPlayers} options={agg.minPlayerOptions.map((n) => ({ value: n, label: n ? `≥ ${n}` : "Nessun minimo" }))} />
        <div className="ml-auto flex overflow-hidden rounded border border-zinc-700 text-sm">
          {(["combo", "parti"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 ${tab === t ? "bg-orange-500/20 text-orange-200" : "text-zinc-300 hover:bg-zinc-800"}`}>
              {t === "combo" ? "Combo esatte" : "Singole parti"}
            </button>
          ))}
        </div>
      </div>

      {view && (
        <p className="text-sm text-zinc-400">
          Dal {view.range.from} al {view.range.to}: <strong className="text-zinc-200">{view.totals.tournaments}</strong> tornei,{" "}
          <strong className="text-zinc-200">{view.totals.entries}</strong> giocatori a podio. Delta rispetto a {view.previousRange.from} → {view.previousRange.to} ({view.totals.previousEntries} giocatori a podio).
        </p>
      )}

      {tab === "parti" && (
        <div className="flex flex-wrap gap-2">
          {PART_TYPES.map((t) => (
            <button key={t} onClick={() => setPartType(t)} className={`rounded px-2.5 py-1 text-sm ring-1 ${partType === t ? "bg-zinc-800 text-white ring-zinc-500" : "text-zinc-400 ring-zinc-800 hover:text-zinc-200"}`}>
              {PART_LABELS[t]}
            </button>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded border border-zinc-800">
        <table className="w-full text-sm">
          <thead className="bg-zinc-900">
            <tr>
              <th className="px-3 py-2 text-right font-medium text-zinc-500">#</th>
              <Th k="name" label={tab === "combo" ? "Combo" : PART_LABELS[partType]} sort={sort} setSort={setSort} align="left" />
              <th className="px-3 py-2 text-left font-medium text-zinc-400">Gen</th>
              <Th k="presences" label="Podi" sort={sort} setSort={setSort} />
              <Th k="tournaments" label="Tornei" sort={sort} setSort={setSort} />
              <Th k="share" label="Share" sort={sort} setSort={setSort} />
              <Th k="score" label="Score pesato" sort={sort} setSort={setSort} />
              <Th k="deltaScore" label="Δ score" sort={sort} setSort={setSort} />
              <th className="px-3 py-2 text-left font-medium text-zinc-400">Fonti</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {(tab === "combo" ? combos : parts).map((r, i) => (
              <tr key={"comboKey" in r ? r.comboKey : `${r.partType}|${r.name}`} className="hover:bg-zinc-900/60">
                <td className="px-3 py-2 text-right text-zinc-500">{i + 1}</td>
                <td className="px-3 py-2 font-medium">{"label" in r ? r.label : r.name}</td>
                <td className="px-3 py-2">
                  <Badge gen={r.generation} />
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.presences}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.tournaments}</td>
                <td className="px-3 py-2 text-right tabular-nums">{Math.round(r.share * 100)}%</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.score.toFixed(1)}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  <Delta row={r} />
                </td>
                <td className="max-w-[14rem] px-3 py-2">{sources(r.sources)}</td>
              </tr>
            ))}
            {(tab === "combo" ? combos : parts).length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-zinc-500">
                  Nessun torneo in questa finestra con i filtri scelti.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-zinc-500">
        Share = giocatori a podio che la usano / giocatori a podio nella finestra. Score pesato: {agg.scoring.formula}.
      </p>
    </div>
  );
}
