/** Embed Discord costruiti SOLO dagli aggregati pre-calcolati. */
import { EmbedBuilder } from "discord.js";
import type { Images } from "../lib/images";
import type { AggregateView, Aggregates, ComboRow, PartRow, PartType } from "../schema/types";

const COLOR = 0xe67e22;
const pct = (share: number) => `${Math.round(share * 100)}%`;
const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export const PART_LABELS: Record<PartType, string> = {
  blade: "Blade",
  ratchet: "Ratchet",
  bit: "Bit",
  lockChip: "Lock chip (CX)",
  mainBlade: "Main blade (CX)",
  assistBlade: "Assist blade (CX)",
};

function delta(row: { isNew: boolean; deltaScore: number }): string {
  if (row.isNew) return "🆕";
  if (row.deltaScore > 0.5) return `▲${row.deltaScore.toFixed(1)}`;
  if (row.deltaScore < -0.5) return `▼${Math.abs(row.deltaScore).toFixed(1)}`;
  return "＝";
}

export function comboLine(i: number, c: ComboRow): string {
  const podi = c.presences === 1 ? "1 podio" : `${c.presences} podi`;
  return `**${i}.** ${c.label} \`${c.generation}\` — ${podi} · ${pct(c.share)} · ${c.score.toFixed(1)} pt ${delta(c)}`;
}

function partLine(i: number, p: PartRow): string {
  const gen = p.generation ? ` \`${p.generation}\`` : "";
  return `**${i}.** ${p.name}${gen} — ${p.presences} podi · ${pct(p.share)} · ${p.score.toFixed(1)} pt ${delta(p)}`;
}

export function footer(agg: Aggregates, view: AggregateView, images?: Images): string {
  const filters = [`${view.window} giorni al ${fmtDate(view.range.to)}`, `${view.totals.tournaments} tornei`, `${view.totals.entries} giocatori a podio`];
  if (view.rankedOnly) filters.push("solo ranked");
  if (view.minPlayers) filters.push(`≥${view.minPlayers} giocatori`);
  return `${filters.join(" · ")}\nPresenze a podio (1°–3°), non win-rate: vediamo solo chi arriva a podio. Δ vs ${view.window} giorni precedenti.${images?.credit ? `\n${images.credit}` : ""}${agg.demo ? "\n⚠️ DATI DI ESEMPIO" : ""}`;
}

const title = (agg: Aggregates, t: string) => (agg.demo ? `[ESEMPIO] ${t}` : t);

export function metaEmbed(agg: Aggregates, view: AggregateView, images: Images, limit = 10): EmbedBuilder {
  const e = new EmbedBuilder().setColor(COLOR).setTitle(title(agg, `🌀 Meta Beyblade X · ultimi ${view.window} giorni`)).setFooter({ text: footer(agg, view, images) });
  if (!view.combos.length) return e.setDescription("Nessun torneo in questa finestra con i filtri scelti.");
  const thumb = images.combo(view.combos[0].build).blade;
  if (thumb) e.setThumbnail(thumb);
  return e.setDescription(view.combos.slice(0, limit).map((c, i) => comboLine(i + 1, c)).join("\n"));
}

export function partsEmbed(agg: Aggregates, view: AggregateView, type: PartType, images: Images, limit = 10): EmbedBuilder {
  const rows = view.parts[type];
  const e = new EmbedBuilder().setColor(COLOR).setTitle(title(agg, `🔩 ${PART_LABELS[type]} · ultimi ${view.window} giorni`)).setFooter({ text: footer(agg, view, images) });
  const thumb = rows[0] ? images.part(type, rows[0].name) : null;
  if (thumb) e.setThumbnail(thumb);
  return e.setDescription(rows.length ? rows.slice(0, limit).map((p, i) => partLine(i + 1, p)).join("\n") : "Nessun dato in questa finestra.");
}

export function bladeEmbed(agg: Aggregates, view: AggregateView, blade: string, images: Images): EmbedBuilder {
  const rows = view.combos.filter((c) => (c.build.kind === "cx" ? `${c.build.lockChip} ${c.build.mainBlade}` : c.build.blade).toLowerCase() === blade.toLowerCase());
  const e = new EmbedBuilder().setColor(COLOR).setTitle(title(agg, `🔍 ${blade} · combo a podio (${view.window} giorni)`)).setFooter({ text: footer(agg, view, images) });
  const thumb = rows[0] ? images.combo(rows[0].build).blade : images.blade(blade);
  if (thumb) e.setThumbnail(thumb);
  if (!rows.length) return e.setDescription("Nessun podio con questa blade nella finestra.");
  const sources = [...new Set(rows.flatMap((r) => r.sources))].slice(0, 3).map((id) => agg.tournaments[id]).filter(Boolean);
  e.setDescription(rows.slice(0, 8).map((c, i) => comboLine(i + 1, c)).join("\n"));
  if (sources.length) e.addFields({ name: "Fonti", value: sources.map((t) => `[${t.name}](${t.sourceUrl}) · ${fmtDate(t.date)}`).join("\n") });
  return e;
}

const QUESTIONS = [
  "E voi cosa state usando nel vostro deck? 👇",
  "Quale combo di questa lista vi sembra sopravvalutata?",
  "C'è una combo che vi ha sorpreso in battaglia ultimamente?",
  "Se doveste costruire un deck 3on3 da questa top 5, quale scegliereste?",
];

export function weeklyEmbed(agg: Aggregates, view: AggregateView, weekSeed: number, images: Images): EmbedBuilder {
  const e = new EmbedBuilder().setColor(COLOR).setTitle(title(agg, `🌀 Il meta della settimana · ${fmtDate(agg.asOf)}`)).setFooter({ text: footer(agg, view, images) });
  if (view.totals.tournaments < 2) {
    return e.setDescription(
      "Negli ultimi 30 giorni sono arrivati troppo pochi risultati per una classifica sensata.\n\nVe lo chiediamo direttamente: **qual è la combo che vi sta dando più soddisfazioni?** 👇",
    );
  }
  e.setDescription("Le combo che salgono più spesso sul podio (1°–3°) nei tornei raccolti.");
  const thumb = images.combo(view.combos[0].build).blade;
  if (thumb) e.setThumbnail(thumb);
  e.addFields({ name: "🏆 Top 5 combo", value: view.combos.slice(0, 5).map((c, i) => comboLine(i + 1, c)).join("\n") });
  const top3 = (t: PartType) => view.parts[t].slice(0, 3).map((p) => `${p.name} (${p.presences})`).join("\n") || "—";
  e.addFields({ name: "⚔️ Blade", value: top3("blade"), inline: true }, { name: "🔩 Bit", value: top3("bit"), inline: true }, { name: "⚙️ Ratchet", value: top3("ratchet"), inline: true });
  const news = view.combos.slice(0, 10).filter((c) => c.isNew);
  if (news.length) e.addFields({ name: "📈 Nuove in top 10", value: news.slice(0, 4).map((c) => c.label).join(", ") });
  e.addFields({ name: "💬 Parliamone", value: QUESTIONS[weekSeed % QUESTIONS.length] });
  return e;
}

const MEDALS = ["🥇", "🥈", "🥉"];

/** Schede illustrate per le prime 3 combo: foto blade, icona generazione/lock chip, bit. */
export function podiumCards(view: AggregateView, images: Images, count = 3): EmbedBuilder[] {
  return view.combos.slice(0, count).map((c, i) => {
    const img = images.combo(c.build);
    const podi = c.presences === 1 ? "1 podio" : `${c.presences} podi`;
    const card = new EmbedBuilder()
      .setColor(COLOR)
      .setAuthor({ name: `${MEDALS[i]} #${i + 1} · ${c.generation}`, ...(img.badge ? { iconURL: img.badge } : {}) })
      .setTitle(c.label)
      .setDescription(`**${podi}** · ${pct(c.share)} dei podi · ${c.score.toFixed(1)} pt ${delta(c)}${c.wins ? ` · ${c.wins} vittorie` : ""}`)
      .setFooter({ text: `Ratchet ${c.build.ratchet} · Bit ${c.build.bit}`, ...(img.bit ? { iconURL: img.bit } : {}) });
    if (img.blade) card.setThumbnail(img.blade);
    return card;
  });
}
