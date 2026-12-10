# data/raw — sorgente primaria

Qui vanno i risultati dei tornei, **uno per file**. Finché questa cartella è vuota,
`npm run build:data` usa i dati di esempio di `data/fixtures/raw/` e marca lo snapshot
come *demo* (il bot non pubblica il post settimanale).

## Post WBO incollato (`.txt`)

```
---
tournamentId: 2026-12-06-milano-x-cup-4
name: Milano X Cup #4
date: 2026-12-06
ranked: true
stadium: Xtreme Stadium
playerCount: 32
format: 3on3
sourceUrl: https://worldbeyblade.org/Thread-...
---
1st Place: blader WizardRod 1-60H SharkScale 1-70LR PegasusBlast W9-60LR
2nd Place: ...
3rd Place: ...
```

Sotto la riga `---` incolla il testo del post così com'è: abbreviazioni, "(First Stage)",
emoji e nomi attaccati vengono gestiti. Quello che non viene capito finisce in
`data/review/unmatched.json`.

## CSV (`.csv`)

Una riga per combo:
`tournamentId,name,date,ranked,stadium,playerCount,format,sourceUrl,placement,player,blade,ratchet,bit,lockChip,mainBlade,assistBlade`
(per le CX lascia vuota `blade` e compila `lockChip`, `mainBlade`, `assistBlade`).
