export function Disclaimer({ demo }: { demo: boolean }) {
  return (
    <div className="space-y-2">
      {demo && (
        <p className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          ⚠️ <strong>Dati di esempio.</strong> data/raw è vuota: queste classifiche vengono dalle fixture di test, non da tornei reali.
        </p>
      )}
      <p className="rounded border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-300">
        <strong>Come leggere i numeri:</strong> contiamo le <em>presenze a podio</em> (1°–3° posto), non il win-rate.{" "}
        <strong>Survivorship bias:</strong> vediamo solo le combo di chi arriva a podio, non quelle eliminate ai gironi né quanto
        sono state giocate in totale. Una combo assente non è per forza debole.
      </p>
    </div>
  );
}
