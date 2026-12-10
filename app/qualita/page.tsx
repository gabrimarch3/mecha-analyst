import { Disclaimer } from "@/components/Disclaimer";
import { loadIndex, loadQuality, loadUnmatched } from "@/lib/data";

export const dynamic = "force-static";

const REASONS: Record<string, string> = {
  unknown_blade: "Blade sconosciuta",
  ambiguous_blade: "Blade ambigua",
  unknown_ratchet: "Ratchet sconosciuto",
  unknown_bit: "Bit sconosciuta",
  unknown_assist: "Assist blade sconosciuta",
  no_placement: "Senza piazzamento",
  invalid_tournament: "Torneo non valido",
  duplicate_tournament: "Torneo duplicato",
  invalid_row: "Riga non valida",
};

export default function QualityPage() {
  const q = loadQuality();
  const index = loadIndex();
  const unmatched = loadUnmatched();
  if (!q) return <p className="text-zinc-400">Nessuno snapshot trovato. Lancia <code>npm run build:data</code>.</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Qualità dati</h1>
        <p className="text-sm text-zinc-400">
          Ultimo snapshot: <strong className="text-zinc-200">{q.asOf}</strong> · generato {q.generatedAt.replace("T", " ").slice(0, 16)} UTC · sorgente <code>{q.rawDir}</code>
        </p>
      </div>
      <Disclaimer demo={q.demo} />

      <section className="grid gap-3 sm:grid-cols-4">
        {[
          ["Tornei", q.totals.tournaments],
          ["Giocatori a podio", q.totals.entries],
          ["Combo registrate", q.totals.combos],
          ["Da revisionare", q.totals.unmatched],
        ].map(([label, n]) => (
          <div key={label} className="rounded border border-zinc-800 bg-zinc-900 p-3">
            <div className="text-2xl font-semibold tabular-nums">{n}</div>
            <div className="text-xs text-zinc-400">{label}</div>
          </div>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Tornei inclusi</h2>
        <div className="overflow-x-auto rounded border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Data</th>
                <th className="px-3 py-2 text-left font-medium">Torneo</th>
                <th className="px-3 py-2 text-right font-medium">Giocatori a podio</th>
                <th className="px-3 py-2 text-right font-medium">Combo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {q.tournamentsIncluded.map((t) => (
                <tr key={t.tournamentId}>
                  <td className="px-3 py-2 tabular-nums text-zinc-400">{t.date}</td>
                  <td className="px-3 py-2">
                    <a href={t.sourceUrl} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
                      {t.name}
                    </a>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{t.entries}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{t.combos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Scarti da revisionare ({unmatched?.count ?? 0})</h2>
        <p className="text-sm text-zinc-400">
          Righe non interpretate con certezza: non sono nelle classifiche. Per recuperarle aggiungi un alias in <code>data/catalog/aliases.json</code> (o una parte in{" "}
          <code>parts.json</code>) e lancia <code>npm run review:apply</code>.
        </p>
        <div className="overflow-x-auto rounded border border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900 text-zinc-400">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Motivo</th>
                <th className="px-3 py-2 text-left font-medium">Dettaglio</th>
                <th className="px-3 py-2 text-left font-medium">Riga grezza</th>
                <th className="px-3 py-2 text-left font-medium">Torneo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {(unmatched?.records ?? []).map((u, i) => (
                <tr key={i}>
                  <td className="whitespace-nowrap px-3 py-2 text-amber-300">{REASONS[u.reason] ?? u.reason}</td>
                  <td className="px-3 py-2">{u.detail}</td>
                  <td className="px-3 py-2 font-mono text-xs text-zinc-400">{u.raw}</td>
                  <td className="px-3 py-2 text-xs text-zinc-400">{u.tournamentId ?? u.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Nota metodologica</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-300">
          {q.methodology.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </section>

      {index && index.snapshots.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Storico snapshot</h2>
          <ul className="text-sm text-zinc-400">
            {index.snapshots.map((s) => (
              <li key={s.asOf}>
                {s.asOf}
                {s.demo ? " (esempio)" : ""} · {s.tournaments} tornei · {s.entries} giocatori a podio · {s.unmatched} scarti
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
