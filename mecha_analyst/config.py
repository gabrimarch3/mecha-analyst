import os
from dataclasses import dataclass
from zoneinfo import ZoneInfo


def _int(name: str, default: int) -> int:
    value = os.getenv(name, "").strip()
    return int(value) if value else default


@dataclass(frozen=True)
class Config:
    discord_token: str = os.getenv("DISCORD_TOKEN", "")
    guild_id: int = _int("GUILD_ID", 0)
    # Webhook "Mecha Analyst" del canale #meta-beyblade-x (Impostazioni canale > Integrazioni > Webhook > Copia URL)
    webhook_url: str = os.getenv("WEBHOOK_URL", "")
    # Usato solo se WEBHOOK_URL manca: il bot pubblica col proprio nome in questo canale
    meta_channel_id: int = _int("META_CHANNEL_ID", 0)

    thread_url: str = os.getenv(
        "WBO_THREAD_URL",
        "https://worldbeyblade.org/Thread-Winning-Combinations-at-WBO-Organized-Events-Beyblade-X-BBX",
    )
    max_pages: int = _int("MAX_PAGES", 6)           # pagine del thread lette a ogni aggiornamento
    request_delay: int = _int("REQUEST_DELAY", 4)   # secondi tra una richiesta e l'altra (gentili col sito)
    window_days: int = _int("WINDOW_DAYS", 30)      # periodo analizzato

    timezone: ZoneInfo = ZoneInfo(os.getenv("TZ", "Europe/Rome"))
    post_weekday: int = _int("POST_WEEKDAY", 0)     # 0 = lunedì
    post_hour: int = _int("POST_HOUR", 19)
    post_minute: int = _int("POST_MINUTE", 37)

    db_path: str = os.getenv("DB_PATH", "/data/mecha_analyst.sqlite3")
    user_agent: str = os.getenv(
        "USER_AGENT",
        "MechaAnalyst/1.0 (bot della community Discord Mecha Roster; lettura settimanale)",
    )


config = Config()
