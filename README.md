# Mecha Analyst

Tracker del meta competitivo di **Beyblade X** per la community Mecha Roster: bot Discord + pagina web.
Misura le **presenze a podio (1°–3°)** su finestre mobili di 30/60/90 giorni. **Non è un win-rate**, e c'è un
survivorship bias dichiarato: vediamo solo chi arriva a podio.

## Come funziona

```
data/raw/*.txt|csv ──► npm run build:data ──► data/out/snapshots/<data>/  (+ latest/, index.json)
        ▲                     │                      │
data/catalog/parts.json       └──► data/review/unmatched.json   ├──► bot Discord (/meta, post del lunedì)
data/catalog/aliases.json                                        └──► web Next.js (npm run build)
```

- **Sorgente primaria:** i risultati incollati a mano in `data/raw/` (vedi `data/raw/README.md`). Niente scraping live.
- **Catalogo locale:** `data/catalog/parts.json` (BX/UX, CX con lock chip / main blade / assist blade) e `aliases.json`.
- **Niente indovinelli:** ciò che non è certo va in `data/review/unmatched.json` con la riga grezza e il motivo.
  Aggiungi l'alias giusto e lancia `npm run review:apply`.
- **Doppio conteggio:** `tournamentId` → `entryId` (giocatore a podio) → combo. Una combo conta una sola volta per giocatore.
- **Punteggio pesato:** `peso piazzamento (3/2/1) × log2(max(giocatori, 4))`, in `src/pipeline/scoring.ts`.
- Se `data/raw/` è vuota, la pipeline usa le fixture di `data/fixtures/raw/` e marca lo snapshot come **demo**:
  il bot non pubblica il post settimanale con dati di esempio.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm run build:data` | Genera lo snapshot in `data/out/` (`-- --as-of 2026-12-10` per una data precisa) |
| `npm run review:apply` | Rilegge gli alias, riprocessa e mostra cosa è stato risolto |
| `npm run catalog:images -- --dir <clone>` | Aggiorna il manifest delle immagini delle parti |
| `npm run ingest:wbo-usage -- --from-file <pagina>` | Importa la classifica WBO Leagues salvata dal browser (fonte principale) |
| `npm run ingest:wbo-thread` | **Solo in locale.** Scarica i post nuovi del megathread WBO (Discourse, topic 14286) in `data/raw/wbo-thread/` — vedi sotto |
| `npm test` | Test Vitest |
| `npm run build` | Build della pagina web Next.js |
| `npm run bot` | Avvia il bot Discord |

## Classifica WBO Leagues (una volta a settimana, dal browser)

La fonte principale del bot. La pagina https://leagues.worldbeyblade.org/winning-combos/x contiene, oltre alle
righe visibili, la classifica completa (tutte le combo con le parti separate).

1. Apri la pagina in Chrome e aspetta di vedere la tabella (se compare la verifica di Cloudflare, completala tu).
2. Salva con Ctrl/Cmd+S → "Pagina web, completa".
3. `npm run ingest:wbo-usage -- --from-file ~/Downloads/Winning_Combo_Usage_-_X_Format.htm`
4. `git add data/raw/wbo-usage && git commit -m "WBO <data>" && git push` → Dokploy aggiorna il bot.

Sono totali di sempre: il bot calcola i nuovi podi della settimana confrontando l'ultimo salvataggio con il precedente.
Salvalo ogni lunedì prima delle 19:37 per avere il trend nel post settimanale.

## Megathread WBO (solo in locale)

```bash
npm run ingest:wbo-thread -- --dry-run            # quanti post mancano e quante chiamate servirebbero
npm run ingest:wbo-thread                          # primo run: ultimi 90 giorni; poi solo i post nuovi
npm run ingest:wbo-thread -- --since-days 30 --max-requests 10
npm run ingest:wbo-thread -- --from-file ~/Downloads/14286.json   # JSON salvato dal browser
```

- Legge `/t/14286.json` e `/t/14286/posts.json?post_ids[]=…` (20 ID per chiamata), una richiesta alla volta,
  1,5–2 s tra le richieste, User-Agent `bbx-meta-local-ingest/0.1`, massimo 25 richieste per esecuzione.
- Salva i post in `data/raw/wbo-thread/posts-AAAA-MM.jsonl` (solo in coda, senza duplicati) e lo stato in `state.json`.
- **403** → si ferma subito: il sito non accetta la richiesta (IP da datacenter o protezione). Apri
  `https://worldbeyblade.org/t/14286.json` nel browser, salvalo e usa `--from-file`. Niente browser automatici o trucchi.
- **429** → aspetta una volta quanto chiesto da `Retry-After`; se capita ancora salva quello che ha ed esce.
- Si rifiuta di girare in CI o nel container di Dokploy. `build:data` legge i JSONL senza rete:
  committa `data/raw/wbo-thread/` e il deploy aggiorna il bot.

## Immagini delle parti

I messaggi del bot mostrano le foto di blade, bit e icone BX/UX/CX prese da
[Sun-After-the-Reign/Beyblade-X-Parts-Image-Database](https://github.com/Sun-After-the-Reign/Beyblade-X-Parts-Image-Database)
(foto ufficiali Takara Tomy). Le immagini **non sono copiate** qui: `data/catalog/images.json` le elenca e le linka
fissate a un commit. Quando escono parti nuove:

```bash
git clone --depth 1 https://github.com/Sun-After-the-Reign/Beyblade-X-Parts-Image-Database /tmp/bx-img
npm run catalog:images -- --dir /tmp/bx-img
```

## Bot Discord

`/meta`, `/parti`, `/combo`, `/meta-aggiorna` (staff). Ogni lunedì alle 19:37 ricostruisce lo snapshot e pubblica in
#meta-beyblade-x come "Mecha Analyst" (webhook), aprendo un thread di discussione.

Deploy su Dokploy: build da `Dockerfile`, volume su `/data`, variabili come in `.env.example`.
Ogni push su `main` rideploya.
