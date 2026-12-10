# Mecha Analyst

Il bot **Mecha Roster** con il modulo **Mecha Analyst**: ogni lunedì alle 19:37 legge i risultati dei tornei WBO di Beyblade X e pubblica in **#meta-beyblade-x** le combo più forti dell'ultimo mese, cosa è cambiato rispetto al mese prima e una domanda per far partire la discussione. Sotto al post apre un thread "Meta gg/mm – parliamone".

## Comandi

| Comando | Chi | Cosa fa |
|---|---|---|
| `/meta` | tutti | Top 10 combo dell'ultimo mese |
| `/combo blade:<nome>` | tutti | Le configurazioni di una blade arrivate sul podio (con suggerimenti mentre scrivi) |
| `/meta-aggiorna [pubblica]` | staff (Gestire messaggi) | Rilegge il thread WBO. Senza opzioni mostra un'anteprima solo a te; con `pubblica: True` invia subito il post settimanale |

## Da dove prende i dati

Dal thread pubblico del forum WBO *Winning Combinations at WBO Organized Events – Beyblade X (BBX)*, dove gli organizzatori scrivono le combo dei primi 3 classificati di ogni torneo. Non esiste un'API: il bot legge le ultime pagine del thread (6 di default, con 4 secondi di pausa tra una pagina e l'altra) e interpreta il testo.

Punteggio: 1° posto = 3 punti, 2° = 2, 3° (o piazzamento non indicato) = 1. Classifica sugli ultimi 30 giorni, confrontata con i 30 giorni precedenti.

Se in un mese ci sono meno di 3 tornei nuovi, invece della classifica pubblica un messaggio breve con una domanda alla community.

**Limiti onesti:** ogni post del forum è scritto a mano, quindi qualche combo scritta in modo strano può sfuggire. Le parti uscite dopo dicembre 2026 vanno aggiunte in `mecha_analyst/parts.py` (le blade scritte tutte attaccate, tipo `NuovaBlade`, vengono comunque riconosciute).

## Deploy su Dokploy

1. **Metti il codice su un repository Git** (GitHub, GitLab o Gitea collegato a Dokploy). Non caricare mai il file `.env`, che è già escluso da `.gitignore`.
2. In Dokploy: **Create Service → Application**, scegli il repository e come Build Type **Dockerfile**.
3. Scheda **Environment**: copia il contenuto di `.env.example` e compila:
   - `DISCORD_TOKEN`: il token del bot Mecha Roster (lo stesso usato dal server MCP; vanno bene entrambi connessi insieme)
   - `WEBHOOK_URL`: l'URL del webhook "Mecha Analyst" (lo trovi in Discord, nelle impostazioni del canale #meta-beyblade-x → Integrazioni → Webhook)
4. Scheda **Advanced → Volumes / Mounts**: aggiungi un volume montato su `/data` (serve a conservare lo storico per il confronto settimana su settimana).
5. **Deploy**. Nei log dovresti vedere `Connesso come Mecha Roster#3239` e poi `Letti N post`.
6. In Discord usa `/meta-aggiorna` per vedere l'anteprima; se ti piace, `/meta-aggiorna pubblica: True` per il primo post.

In alternativa, su qualsiasi server con Docker: crea `.env` da `.env.example` e lancia `docker compose up -d --build`.

## Prova senza Discord

```bash
pip install -r requirements.txt
python -m mecha_analyst.cli --pages 2   # legge il thread WBO e stampa il post
python tests/test_offline.py            # test su dati di esempio, senza internet
```
