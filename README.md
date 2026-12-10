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
| `npm run ingest:wbo-usage` | Facoltativo: salva le ultime pagine del thread WBO in `data/raw-wbo/` (cache 7 giorni, 5 s tra le richieste; se il sito blocca le richieste automatiche si ferma) |
| `npm test` | Test Vitest |
| `npm run build` | Build della pagina web Next.js |
| `npm run bot` | Avvia il bot Discord |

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
