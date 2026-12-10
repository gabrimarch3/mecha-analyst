import { loadAggregates } from "@/lib/data";
import { USAGE_PART_TYPES, type UsageRow } from "../../src/pipeline/usage";

export const dynamic = "force-static";

const LABELS: Record<string, string> = { blade: "Blade", ratchet: "Ratchet", bit: "Bit", lockChip: "Lock chip", overBlade: "Over blade", assistBlade: "Assist blade" };
const pct = (x: number) => `${(x * 100).toFixed(x >= 0.1 ? 0 : 1)}%`;

function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="text-zinc-600">—</span>;
  return <span className={v > 0 ? "text-emerald-400" : "text-zinc-500"}>{v > 0 ? `+${v}` : "＝"}</span>;
}

function ComboTable({ rows }: { rows: UsageRow[] }) {
  return (
    <div className="overflow-x-auto rounded border border-zinc-800">
      <table className="w-full text-sm">
        <thead className="bg-zinc-900 text-zinc-400">
          <tr>
            <th className="px-3 py-2 text-right font-medium">#</th>
            <th className="px-3 py-2 text-left font-medium">Combo</th>
            <th className="px-3 py-2 text-left font-medium">Gen</th>
            <th className="px-3 py-2 text-right font-medium">Podi</th>
            <th className="px-3 py-2 text-right font-medium">Share</th>
            <th className="px-3 py-2 text-right font-medium">Tornei</th>
            <th className="px-3 py-2 text-right font-medium">Δ settimana</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-800">
          {rows.map((r, i) => (
            <tr key={r.combo} className="hover:bg-zinc-900/60">
              <td className="px-3 py-2 text-right text-zinc-500">{i + 1}</td>
              <td className="px-3 py-2 font-medium">
                {r.label} <span className="ml-1 font-mono text-xs text-zinc-500">{r.combo}</span>
              </td>
              <td className="px-3 py-2 text-xs text-zinc-300">{r.generation ?? "—"}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.total}</td>
              <td className="px-3 py-2 text-right tabular-nums">{pct(r.share)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{r.events}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                <Delta v={r.delta} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function WboPage() {
  const u = loadAggregates()?.wboUsage;
  if (!u) {
    return (
      <p className="text-zinc-400">
        Nessuna classifica WBO importata. Salva la pagina WBO Leagues dal browser e lancia <code>npm run ingest:wbo-usage -- --from-file …</code>.
      </p>
    );
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Classifica WBO Leagues</h1>
        <p className="text-sm text-zinc-400">
          Aggiornata al {u.latest.capturedOn} · {u.latest.totals.usages} presenze a podio di sempre · {u.latest.totals.uniqueCombos} combo · {u.latest.totals.bladers} bladers ·{" "}
          {u.previous ? `+${u.newUsages} dal ${u.previous.capturedOn}` : "il trend settimanale parte dal prossimo aggiornamento"} ·{" "}
          <a href={u.source} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
            fonte
          </a>
        </p>
      </div>
      <p className="rounded border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-300">
        Totali di <em>sempre</em> delle presenze a podio pubblicate dalla WBO, salvati a mano una volta a settimana. Non è un win-rate e vale il
        survivorship bias: vediamo solo chi arriva a podio.
      </p>
      {u.risers.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">📈 Più salite questa settimana</h2>
          <ComboTable rows={u.risers.slice(0, 15)} />
        </section>
      )}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">🏆 Combo più presenti a podio</h2>
        <ComboTable rows={u.combos.slice(0, 50)} />
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        {USAGE_PART_TYPES.map((t) => (
          <div key={t} className="rounded border border-zinc-800">
            <h3 className="border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-semibold">{LABELS[t]}</h3>
            <ul className="divide-y divide-zinc-800 text-sm">
              {u.parts[t].slice(0, 8).map((p) => (
                <li key={p.name} className="flex justify-between px-3 py-1.5">
                  <span>{p.name}</span>
                  <span className="tabular-nums text-zinc-400">
                    {p.total} · {pct(p.share)} <Delta v={p.delta} />
                  </span>
                </li>
              ))}
              {u.parts[t].length === 0 && <li className="px-3 py-1.5 text-zinc-500">—</li>}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
