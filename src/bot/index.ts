/**
 * Bot Discord "Mecha Roster" con il modulo Mecha Analyst.
 *
 * - All'avvio e ogni lunedì costruisce uno snapshot da data/raw (snapshot settimanale, niente scraping live).
 * - Il post settimanale esce col nome "Mecha Analyst" tramite il webhook di #meta-beyblade-x.
 * - I comandi leggono solo gli aggregati pre-calcolati.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  ApplicationCommandOptionType,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  WebhookClient,
  EmbedBuilder,
  type ChatInputCommandInteraction,
  type TextChannel,
} from "discord.js";
import { buildData, todayRome } from "../pipeline/build-data";
import { Catalog } from "../pipeline/catalog";
import { PART_TYPES, viewKey, type Aggregates, type PartType } from "../schema/types";
import { Images } from "../lib/images";
import { PART_LABELS, bladeEmbed, metaEmbed, partsEmbed, podiumCards, weeklyEmbed } from "./embeds";
import { USAGE_PART_LABELS, usageBladeEmbed, usageCards, usageMetaEmbed, usagePartsEmbed, usageWeeklyEmbed } from "./usage-embeds";
import type { UsagePartType } from "../ingest/wbo-usage-core";

const env = (name: string, fallback = "") => process.env[name]?.trim() || fallback;
const cfg = {
  token: env("DISCORD_TOKEN"),
  guildId: env("GUILD_ID"),
  webhookUrl: env("WEBHOOK_URL"),
  channelId: env("META_CHANNEL_ID"),
  postWeekday: Number(env("POST_WEEKDAY", "0")), // 0 = lunedì
  postHour: Number(env("POST_HOUR", "19")),
  postMinute: Number(env("POST_MINUTE", "37")),
  outDir: env("OUT_DIR", existsSync("/data") ? "/data/out" : "data/out"),
  statePath: env("STATE_PATH", existsSync("/data") ? "/data/state.json" : "data/state.json"),
};
if (!cfg.token) throw new Error("Manca DISCORD_TOKEN");

let agg: Aggregates;
const images = Images.load();
const blades = (() => {
  const c = Catalog.load();
  return [...new Set([...c.blades.values()].map((b) => b.name))].sort();
})();

function rebuild(): Aggregates {
  agg = buildData({ outDir: cfg.outDir, reviewDir: dirname(cfg.outDir) + "/review" }).aggregates;
  return agg;
}

const view = (window = 30, rankedOnly = false, minPlayers = 0) => agg.views[viewKey(window, rankedOnly, "all", minPlayers)];

// ---------- Stato (ultimo post settimanale) ----------
type State = { lastWeekly?: string };
const loadState = (): State => (existsSync(cfg.statePath) ? JSON.parse(readFileSync(cfg.statePath, "utf8")) : {});
const saveState = (s: State) => {
  mkdirSync(dirname(cfg.statePath), { recursive: true });
  writeFileSync(cfg.statePath, JSON.stringify(s));
};

function romeNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday);
  return { weekday, hour: Number(parts.hour), minute: Number(parts.minute) };
}

function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

// ---------- Post settimanale ----------
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

/** Contenuto del post settimanale: classifica WBO se c'è, altrimenti tornei caricati (mai dati di esempio). */
function weeklyContent(): { embeds: import("discord.js").EmbedBuilder[] } | null {
  const seed = Number(isoWeek().slice(-2));
  if (agg.wboUsage) return { embeds: [usageWeeklyEmbed(agg.wboUsage, seed, images), ...usageCards(agg.wboUsage, images)] };
  if (agg.demo) return null;
  const v30 = view(30);
  return { embeds: [weeklyEmbed(agg, v30, seed, images), ...(v30.totals.tournaments >= 2 ? podiumCards(v30, images) : [])] };
}

async function publishWeekly(): Promise<string> {
  rebuild();
  const content = weeklyContent();
  if (!content) return "⏸️ Ci sono solo dati di ESEMPIO: post settimanale non pubblicato.";
  const week = isoWeek();
  const embeds = content.embeds;
  const threadName = `Meta ${agg.asOf.slice(8, 10)}/${agg.asOf.slice(5, 7)} – parliamone`;

  let channelId: string;
  let messageId: string;
  if (cfg.webhookUrl) {
    const webhook = new WebhookClient({ url: cfg.webhookUrl });
    const msg = await webhook.send({ username: "Mecha Analyst", embeds });
    channelId = msg.channel_id;
    messageId = msg.id;
  } else {
    const channel = (await client.channels.fetch(cfg.channelId)) as TextChannel;
    const msg = await channel.send({ embeds });
    channelId = channel.id;
    messageId = msg.id;
  }
  try {
    const channel = (await client.channels.fetch(channelId)) as TextChannel;
    await channel.threads.create({ name: threadName, startMessage: messageId, autoArchiveDuration: 10080 });
  } catch (e) {
    console.warn("Thread di discussione non creato:", e);
  }
  saveState({ ...loadState(), lastWeekly: week });
  return `✅ Post settimanale pubblicato (${week}).`;
}

function startScheduler() {
  setInterval(async () => {
    const now = romeNow();
    if (now.weekday !== cfg.postWeekday || now.hour !== cfg.postHour || now.minute !== cfg.postMinute) return;
    if (loadState().lastWeekly === isoWeek()) return;
    try {
      console.log(await publishWeekly());
    } catch (e) {
      console.error("Post settimanale non riuscito:", e);
    }
  }, 30_000);
}

// ---------- Comandi slash ----------
const windowOption = {
  name: "finestra",
  description: "Periodo analizzato",
  type: ApplicationCommandOptionType.Integer,
  required: false,
  choices: [30, 60, 90].map((d) => ({ name: `${d} giorni`, value: d })),
} as const;

const sourceOption = {
  name: "fonte",
  description: "Classifica WBO (default se disponibile) o tornei caricati a mano",
  type: ApplicationCommandOptionType.String,
  required: false,
  choices: [
    { name: "Classifica WBO", value: "wbo" },
    { name: "Tornei caricati", value: "tornei" },
  ],
} as const;

const ALL_PART_CHOICES: { name: string; value: string }[] = [
  ...PART_TYPES.map((t) => ({ name: PART_LABELS[t], value: t })),
  { name: USAGE_PART_LABELS.overBlade, value: "overBlade" },
];

const commands = [
  {
    name: "meta",
    description: "Le combo Beyblade X più presenti sul podio",
    options: [
      sourceOption,
      windowOption,
      { name: "solo_ranked", description: "Solo tornei ranked", type: ApplicationCommandOptionType.Boolean, required: false },
      {
        name: "giocatori_min",
        description: "Solo tornei con almeno N giocatori",
        type: ApplicationCommandOptionType.Integer,
        required: false,
        choices: [0, 16, 32, 64].map((n) => ({ name: n ? `≥ ${n}` : "tutti", value: n })),
      },
    ],
  },
  {
    name: "parti",
    description: "Le singole parti più presenti sul podio",
    options: [
      { name: "tipo", description: "Tipo di parte", type: ApplicationCommandOptionType.String, required: true, choices: ALL_PART_CHOICES },
      sourceOption,
      windowOption,
    ],
  },
  {
    name: "combo",
    description: "Le configurazioni di una blade arrivate sul podio",
    options: [{ name: "blade", description: "Es. Wizard Rod", type: ApplicationCommandOptionType.String, required: true, autocomplete: true }, sourceOption, windowOption],
  },
  {
    name: "aiuto",
    description: "Mostra tutti i comandi di Mecha Analyst",
  },
  {
    name: "meta-aggiorna",
    description: "(Staff) Ricostruisce lo snapshot; con pubblica=True invia il post settimanale",
    default_member_permissions: PermissionFlagsBits.ManageMessages.toString(),
    dm_permission: false,
    options: [{ name: "pubblica", description: "Pubblica subito in #meta-beyblade-x", type: ApplicationCommandOptionType.Boolean, required: false }],
  },
];

function helpEmbed(isStaff: boolean): EmbedBuilder {
  const u = agg.wboUsage;
  const source = u
    ? `Classifica **WBO Leagues** aggiornata al ${u.latest.capturedOn.slice(8, 10)}/${u.latest.capturedOn.slice(5, 7)} (${u.latest.totals.usages} presenze a podio di sempre).`
    : "Tornei caricati dallo staff.";
  const e = new EmbedBuilder()
    .setColor(0xe67e22)
    .setTitle("🌀 Mecha Analyst · comandi")
    .setDescription(`Il bot che segue il meta competitivo di Beyblade X.\n${source}`)
    .addFields(
      { name: "/meta", value: "Le combo più presenti sul podio.\nOpzioni: `fonte` (classifica WBO o tornei caricati), `finestra` 30/60/90 giorni, `solo_ranked`, `giocatori_min` (le ultime tre valgono per i tornei caricati)." },
      { name: "/parti `tipo`", value: "Le singole parti più presenti: blade, ratchet, bit e parti CX (lock chip, main/over/assist blade).\nOpzioni: `fonte`, `finestra`." },
      { name: "/combo `blade`", value: "Tutte le configurazioni di una blade arrivate sul podio. Mentre scrivi ti suggerisce i nomi.\nOpzioni: `fonte`, `finestra`." },
      { name: "/aiuto", value: "Questo messaggio." },
    );
  if (isStaff) {
    e.addFields({ name: "/meta-aggiorna `pubblica` (staff)", value: "Ricostruisce i dati. Senza opzioni mostra l'anteprima del post del lunedì solo a te; con `pubblica: True` lo invia subito in #meta-beyblade-x." });
  }
  e.addFields({
    name: "📅 Ogni lunedì alle 19:37",
    value: "Mecha Analyst pubblica in #meta-beyblade-x il meta della settimana: top combo, le più salite e le parti più usate, con un thread per parlarne.",
  });
  return e.setFooter({ text: "Contiamo le presenze a podio (1°–3°), non il win-rate: vediamo solo chi arriva a podio." });
}

async function handle(i: ChatInputCommandInteraction) {
  if (i.commandName === "aiuto") {
    const isStaff = i.memberPermissions?.has(PermissionFlagsBits.ManageMessages) ?? false;
    return i.reply({ embeds: [helpEmbed(isStaff)], ephemeral: true });
  }
  const window = i.options.getInteger("finestra") ?? (i.commandName === "combo" ? 90 : 30);
  const useWbo = Boolean(agg.wboUsage) && (i.options.getString("fonte") ?? "wbo") === "wbo";
  if (useWbo && agg.wboUsage) {
    const u = agg.wboUsage;
    if (i.commandName === "meta") return i.reply({ embeds: [usageMetaEmbed(u, images)] });
    if (i.commandName === "parti") {
      const t = i.options.getString("tipo", true);
      const type = (t === "mainBlade" ? "blade" : t) as UsagePartType;
      return i.reply({ embeds: [usagePartsEmbed(u, type, images)] });
    }
    if (i.commandName === "combo") return i.reply({ embeds: [usageBladeEmbed(u, i.options.getString("blade", true), images)] });
  }
  if (i.commandName === "parti" && i.options.getString("tipo", true) === "overBlade") {
    return i.reply({ content: "L'over blade è disponibile solo con la classifica WBO.", ephemeral: true });
  }
  if (i.commandName === "meta") {
    const v = view(window, i.options.getBoolean("solo_ranked") ?? false, i.options.getInteger("giocatori_min") ?? 0);
    return i.reply({ embeds: [metaEmbed(agg, v, images)] });
  }
  if (i.commandName === "parti") {
    return i.reply({ embeds: [partsEmbed(agg, view(window), i.options.getString("tipo", true) as PartType, images)] });
  }
  if (i.commandName === "combo") {
    return i.reply({ embeds: [bladeEmbed(agg, view(window), i.options.getString("blade", true), images)] });
  }
  if (i.commandName === "meta-aggiorna") {
    await i.deferReply({ ephemeral: true });
    if (i.options.getBoolean("pubblica")) return i.editReply(await publishWeekly());
    rebuild();
    const content = weeklyContent();
    const fallback = { embeds: [weeklyEmbed(agg, view(30), Number(isoWeek().slice(-2)), images)] };
    const label = agg.wboUsage ? `classifica WBO del ${agg.wboUsage.latest.capturedOn}` : `snapshot ${agg.asOf}${agg.demo ? ", DATI DI ESEMPIO: non verrà pubblicato" : ""}`;
    return i.editReply({ content: `Anteprima (${label}):`, embeds: (content ?? fallback).embeds });
  }
}

client.on(Events.InteractionCreate, async (i) => {
  try {
    if (i.isAutocomplete() && i.commandName === "combo") {
      const q = i.options.getFocused().toLowerCase();
      const cx = [...new Set(view(90).combos.filter((c) => c.build.kind === "cx").map((c) => (c.build.kind === "cx" ? `${c.build.lockChip} ${c.build.mainBlade}` : "")))];
      const wbo = agg.wboUsage ? agg.wboUsage.parts.blade.map((p) => p.name) : [];
      return i.respond([...new Set([...wbo, ...blades, ...cx])].filter((b) => b.toLowerCase().includes(q)).slice(0, 25).map((b) => ({ name: b, value: b })));
    }
    if (i.isChatInputCommand()) await handle(i);
  } catch (e) {
    console.error(e);
    if (i.isRepliable() && !i.replied) await i.reply({ content: "⚠️ Qualcosa è andato storto.", ephemeral: true }).catch(() => {});
  }
});

client.once(Events.ClientReady, async (c) => {
  console.log(`Connesso come ${c.user.tag}`);
  const rest = new REST().setToken(cfg.token);
  const route = cfg.guildId ? Routes.applicationGuildCommands(c.user.id, cfg.guildId) : Routes.applicationCommands(c.user.id);
  await rest.put(route, { body: commands });
  console.log(`Comandi registrati: ${commands.map((x) => "/" + x.name).join(", ")}`);
  startScheduler();
});

rebuild();
client.login(cfg.token);
