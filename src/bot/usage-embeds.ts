/** Embed basati sulla classifica WBO Leagues (snapshot settimanali dei totali). */
import { EmbedBuilder } from "discord.js";
import type { Images } from "../lib/images";
import { normKey } from "../pipeline/catalog";
import type { UsagePartType } from "../ingest/wbo-usage-core";
import type { UsageReport, UsageRow } from "../pipeline/usage";

const COLOR = 0xe67e22;
const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const pct = (x: number) => (x >= 0.1 ? `${Math.round(x * 100)}%` : `${(x * 100).toFixed(1)}%`);
const MEDALS = ["🥇", "🥈", "🥉"];

export const USAGE_PART_LABELS: Record<UsagePartType, string> = {
  blade: "Blade",
  ratchet: "Ratchet",
  bit: "Bit",
  lockChip: "Lock chip (CX)",
  overBlade: "Over blade (CX)",
  assistBlade: "Assist blade (CX)",
};

export function usageFooter(u: UsageReport, images: Images): string {
  const lines = [`WBO Leagues · aggiornato al ${fmtDate(u.latest.capturedOn)} · ${u.latest.totals.usages} presenze a podio di sempre`];
  lines.push(u.previous ? `Δ = nuove presenze dal ${fmtDate(u.previous.capturedOn)} (+${u.newUsages})` : "Il trend settimanale parte dal prossimo aggiornamento");
  lines.push("Presenze a podio, non win-rate: vediamo solo chi arriva a podio.");
  if (images.credit) lines.push(images.credit);
  return lines.join("\n");
}

const gen = (r: UsageRow) => (r.generation ? ` \`${r.generation}\`` : "");
const deltaTxt = (r: UsageRow) => (r.delta === null ? "" : r.delta > 0 ? ` · **+${r.delta}**` : " · ＝");

function line(i: number, r: UsageRow): string {
  return `**${i}.** ${r.label}${gen(r)} — ${r.total} podi · ${pct(r.share)}${deltaTxt(r)}`;
}

function rowImages(r: UsageRow, images: Images) {
  const p = r.parts;
  return {
    blade: p.blade ? images.blade(p.blade) : null,
    badge: p.lockChip ? images.blade(p.lockChip) ?? images.generation("CX") : r.generation ? images.generation(r.generation) : null,
    bit: p.bit ? images.bit(p.bit) : null,
  };
}

export function usageMetaEmbed(u: UsageReport, images: Images, limit = 10): EmbedBuilder {
  const rows = u.combos.slice(0, limit);
  const e = new EmbedBuilder().setColor(COLOR).setTitle("🌀 Meta Beyblade X · classifica WBO").setFooter({ text: usageFooter(u, images) });
  e.setDescription(rows.map((r, i) => line(i + 1, r)).join("\n"));
  const thumb = rows[0] && rowImages(rows[0], images).blade;
  if (thumb) e.setThumbnail(thumb);
  if (u.risers.length) e.addFields({ name: "📈 Più salite questa settimana", value: u.risers.slice(0, 5).map((r) => `${r.label} **+${r.delta}**`).join("\n") });
  return e;
}

export function usagePartsEmbed(u: UsageReport, type: UsagePartType, images: Images, limit = 10): EmbedBuilder {
  const rows = u.parts[type];
  const e = new EmbedBuilder().setColor(COLOR).setTitle(`🔩 ${USAGE_PART_LABELS[type]} · classifica WBO`).setFooter({ text: usageFooter(u, images) });
  if (!rows.length) return e.setDescription("Nessun dato per questo tipo di parte.");
  e.setDescription(rows.slice(0, limit).map((p, i) => `**${i + 1}.** ${p.name} — ${p.total} podi · ${pct(p.share)}${p.delta === null ? "" : p.delta > 0 ? ` · **+${p.delta}**` : " · ＝"}`).join("\n"));
  const thumb = images.part(type === "overBlade" ? "blade" : type === "lockChip" || type === "assistBlade" ? type : type, rows[0].name);
  if (thumb) e.setThumbnail(thumb);
  return e;
}

export function usageBladeEmbed(u: UsageReport, blade: string, images: Images): EmbedBuilder {
  const key = normKey(blade);
  const rows = u.combos.filter((r) => [r.parts.blade, r.parts.lockChip && r.parts.blade ? `${r.parts.lockChip}${r.parts.blade}` : null].some((n) => n && normKey(n) === key));
  const e = new EmbedBuilder().setColor(COLOR).setTitle(`🔍 ${blade} · combo a podio (WBO)`).setFooter({ text: usageFooter(u, images) });
  if (!rows.length) return e.setDescription("Nessuna combo con questa blade tra le prime 150 della classifica WBO.");
  const thumb = rowImages(rows[0], images).blade;
  if (thumb) e.setThumbnail(thumb);
  return e.setDescription(rows.slice(0, 10).map((r, i) => line(i + 1, r)).join("\n"));
}

const QUESTIONS = [
  "E voi cosa state usando nel vostro deck? 👇",
  "Quale di queste combo avete già provato?",
  "C'è una combo che vi ha sorpreso in battaglia ultimamente?",
  "Se doveste costruire un deck 3on3 da questa classifica, quale scegliereste?",
];

export function usageWeeklyEmbed(u: UsageReport, seed: number, images: Images): EmbedBuilder {
  const e = new EmbedBuilder().setColor(COLOR).setTitle(`🌀 Il meta della settimana · ${fmtDate(u.latest.capturedOn)}`).setFooter({ text: usageFooter(u, images) });
  const top = u.risers.length ? u.risers : u.combos;
  const thumb = top[0] && rowImages(top[0], images).blade;
  if (thumb) e.setThumbnail(thumb);

  if (u.previous && u.risers.length) {
    e.setDescription(`Questa settimana la WBO ha registrato **+${u.newUsages}** nuove presenze a podio. Ecco chi è salito di più.`);
    e.addFields({ name: "📈 Le combo più salite", value: u.risers.slice(0, 5).map((r, i) => `**${i + 1}.** ${r.label}${gen(r)} — **+${r.delta}** (${r.total} in totale)`).join("\n") });
  } else {
    e.setDescription("Prima fotografia del meta WBO: da lunedì prossimo vedremo cosa cambia settimana per settimana.");
  }
  e.addFields({ name: "🏆 Top 5 di sempre", value: u.combos.slice(0, 5).map((r, i) => line(i + 1, r)).join("\n") });
  const parts = (t: UsagePartType) => {
    const rows = u.previous ? [...u.parts[t]].sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0)) : u.parts[t];
    return rows.slice(0, 3).map((p) => (u.previous ? `${p.name} (+${p.delta})` : `${p.name} (${p.total})`)).join("\n") || "—";
  };
  e.addFields({ name: "⚔️ Blade", value: parts("blade"), inline: true }, { name: "🔩 Bit", value: parts("bit"), inline: true }, { name: "⚙️ Ratchet", value: parts("ratchet"), inline: true });
  e.addFields({ name: "💬 Parliamone", value: QUESTIONS[seed % QUESTIONS.length] });
  return e;
}

/** Schede illustrate: le 3 più salite della settimana (o le prime 3 di sempre al primo snapshot). */
export function usageCards(u: UsageReport, images: Images, count = 3): EmbedBuilder[] {
  const rows = (u.risers.length ? u.risers : u.combos).slice(0, count);
  return rows.map((r, i) => {
    const img = rowImages(r, images);
    const card = new EmbedBuilder()
      .setColor(COLOR)
      .setAuthor({ name: `${MEDALS[i]} #${i + 1}${r.generation ? ` · ${r.generation}` : ""}`, ...(img.badge ? { iconURL: img.badge } : {}) })
      .setTitle(r.label)
      .setDescription(`${r.delta !== null ? `**+${r.delta}** questa settimana · ` : ""}${r.total} podi di sempre · ${pct(r.share)} · ${r.events} tornei`)
      .setFooter({ text: [r.parts.ratchet ? `Ratchet ${r.parts.ratchet}` : "Ratchet integrato", r.parts.bit ? `Bit ${r.parts.bit}` : null].filter(Boolean).join(" · "), ...(img.bit ? { iconURL: img.bit } : {}) });
    if (img.blade) card.setThumbnail(img.blade);
    return card;
  });
}
