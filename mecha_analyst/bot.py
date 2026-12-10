"""Bot Discord: comandi slash + post settimanale del meta.

Gira con il token del bot "Mecha Roster". Il post settimanale esce col nome
"Mecha Analyst" tramite il webhook del canale #meta-beyblade-x.
"""
import asyncio
import logging
from datetime import datetime, time

import aiohttp
import discord
from discord import app_commands
from discord.ext import tasks

from . import analysis, report
from .config import config
from .parts import BLADES
from .storage import Storage

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("mecha_analyst")

storage = Storage()
refresh_lock = asyncio.Lock()


class MechaRoster(discord.Client):
    def __init__(self):
        super().__init__(intents=discord.Intents.default())
        self.tree = app_commands.CommandTree(self)

    async def setup_hook(self):
        if config.guild_id:
            guild = discord.Object(id=config.guild_id)
            self.tree.copy_global_to(guild=guild)
            await self.tree.sync(guild=guild)
        else:
            await self.tree.sync()
        weekly_post.start()
        self.loop.create_task(safe_refresh())  # dati pronti per i comandi già all'avvio

    async def on_ready(self):
        log.info("Connesso come %s", self.user)


client = MechaRoster()


async def safe_refresh() -> int:
    async with refresh_lock:
        try:
            return await analysis.refresh(storage)
        except Exception:
            log.exception("Aggiornamento dal thread WBO non riuscito")
            return -1


async def publish_weekly(snapshot: analysis.MetaSnapshot) -> None:
    embed = report.weekly_embed(snapshot)
    thread_name = f"Meta {snapshot.end.strftime('%d/%m')} – parliamone"

    if config.webhook_url:
        async with aiohttp.ClientSession() as session:
            webhook = discord.Webhook.from_url(config.webhook_url, session=session)
            message = await webhook.send(embed=embed, username="Mecha Analyst", wait=True)
        channel = client.get_channel(message.channel.id) or await client.fetch_channel(message.channel.id)
        msg_ref = discord.Object(id=message.id)
    else:
        channel = client.get_channel(config.meta_channel_id) or await client.fetch_channel(config.meta_channel_id)
        sent = await channel.send(embed=embed)
        msg_ref = sent

    try:
        await channel.create_thread(name=thread_name, message=msg_ref, auto_archive_duration=10080)
    except discord.HTTPException:
        log.warning("Impossibile creare il thread di discussione", exc_info=True)


@tasks.loop(time=time(config.post_hour, config.post_minute, tzinfo=config.timezone))
async def weekly_post():
    now = datetime.now(config.timezone)
    if now.weekday() != config.post_weekday:
        return
    week = now.strftime("%G-W%V")
    if storage.get_state("last_weekly_post") == week:
        return  # già pubblicato (es. dopo un riavvio)
    await safe_refresh()
    snapshot = analysis.build_snapshot(storage, now)
    await publish_weekly(snapshot)
    storage.set_state("last_weekly_post", week)
    log.info("Post settimanale pubblicato (%s)", week)


@weekly_post.before_loop
async def _wait_ready():
    await client.wait_until_ready()


# ---------- Comandi slash ----------

@client.tree.command(name="meta", description="Le combo Beyblade X più forti nei tornei WBO dell'ultimo mese")
async def meta(interaction: discord.Interaction):
    snapshot = analysis.build_snapshot(storage)
    await interaction.response.send_message(embed=report.meta_embed(snapshot))


async def blade_autocomplete(interaction: discord.Interaction, current: str):
    current = current.lower()
    matches = [b for b in BLADES if current in b.lower()][:25]
    return [app_commands.Choice(name=b, value=b) for b in matches]


@client.tree.command(name="combo", description="Le configurazioni di una blade arrivate sul podio nell'ultimo mese")
@app_commands.describe(blade="Nome della blade, es. Wizard Rod")
@app_commands.autocomplete(blade=blade_autocomplete)
async def combo(interaction: discord.Interaction, blade: str):
    entries = analysis.blade_details(storage, blade)
    await interaction.response.send_message(embed=report.blade_embed(blade, entries))


@client.tree.command(name="meta-aggiorna", description="(Staff) Rilegge il thread WBO; con pubblica=True invia subito il post settimanale")
@app_commands.describe(pubblica="Se vero, pubblica il post in #meta-beyblade-x; altrimenti mostra solo un'anteprima")
@app_commands.default_permissions(manage_messages=True)
@app_commands.guild_only()
async def meta_aggiorna(interaction: discord.Interaction, pubblica: bool = False):
    await interaction.response.defer(ephemeral=True, thinking=True)
    new = await safe_refresh()
    snapshot = analysis.build_snapshot(storage)
    if new < 0:
        await interaction.followup.send("⚠️ Non sono riuscito a leggere il thread WBO. Controlla i log.", ephemeral=True)
        return
    if pubblica:
        await publish_weekly(snapshot)
        await interaction.followup.send(f"✅ Pubblicato. Post nuovi letti: {new}.", ephemeral=True)
    else:
        await interaction.followup.send(
            f"Anteprima (post nuovi letti: {new}):", embed=report.weekly_embed(snapshot), ephemeral=True
        )


def main():
    if not config.discord_token:
        raise SystemExit("Manca DISCORD_TOKEN")
    client.run(config.discord_token, log_handler=None)


if __name__ == "__main__":
    main()
