import { Disclaimer } from "@/components/Disclaimer";
import { MetaExplorer } from "@/components/MetaExplorer";
import { loadAggregates } from "@/lib/data";

export const dynamic = "force-static";

export default function Page() {
  const agg = loadAggregates();
  if (!agg) {
    return <p className="text-zinc-400">Nessuno snapshot trovato. Lancia <code>npm run build:data</code>.</p>;
  }
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Meta competitivo Beyblade X</h1>
        <p className="text-sm text-zinc-400">Snapshot del {agg.asOf}</p>
      </div>
      <Disclaimer demo={agg.demo} />
      <MetaExplorer agg={agg} />
    </div>
  );
}
