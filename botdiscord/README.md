# Riverside RP — Discord Management System

Gestionale centralizzato per il Discord di Riverside RP: un bot Discord multifunzione e un pannello web
amministrativo che usano **lo stesso database PostgreSQL**.

- **Bot** (`bot/index.ts`): processo separato, unico detentore del token Discord.
- **Pannello** (Next.js, `/admin/discord`): configurazione, ticket, accessi, log e permessi.
- **Coda comandi** (`bot_commands`): il pannello accoda le operazioni che richiedono l'API Discord; il bot le esegue
  entro pochi secondi e ne registra l'esito.

---

## 1. Requisiti

- Node.js 20+
- PostgreSQL 14+
- Un'applicazione Discord con bot (Discord Developer Portal)
- (Facoltativo) credenziali Twitch per le notifiche live

## 2. Installazione

```bash
npm install
cp .env.example .env      # poi compila i valori
npm run db:push           # crea/aggiorna le tabelle
npm run db:seed           # moduli, categorie ticket, configurazioni, account founder
```

### Database locale senza installare PostgreSQL

Se non hai un PostgreSQL disponibile, il progetto include un'istanza locale opzionale:

```bash
npm run dev:db            # avvia PostgreSQL su 127.0.0.1:5433 dentro .local-postgres/
npm run db:push
npm run db:seed
```

In produzione usa un PostgreSQL gestito e imposta `DATABASE_URL` di conseguenza.

## 3. Variabili d'ambiente

| Variabile | Obbligatoria | Descrizione |
|---|---|---|
| `DATABASE_URL` | sì | Stringa di connessione PostgreSQL condivisa da sito e bot |
| `DISCORD_TOKEN` | bot | Token del bot (mai nel frontend) |
| `DISCORD_GUILD_ID` | bot | ID del server Riverside RP |
| `DISCORD_BRAND_NAME` | no | Nome mostrato negli embed (default `Riverside RP`) |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | no | App Twitch per le notifiche live |
| `AUTH_SECRET` | sì | Segreto per firmare i cookie di sessione (≥ 16 caratteri) |
| `APP_URL` | no | URL pubblico del pannello (link nel benvenuto) |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | seed | Primo account founder |

## 4. Avvio

Tre processi (due terminali):

```bash
npm run dev          # pannello web su http://localhost:3000
npm run bot          # bot Discord (o: npm run bot:dev)
```

In produzione: `npm run build && npm start` per il pannello e `npm run bot` come servizio (systemd / PM2 / NSSM).

## 5. Configurazione Discord (una volta sola)

1. **Developer Portal → Bot**: abilita i Privileged Gateway Intents `SERVER MEMBERS` e `MESSAGE CONTENT`.
2. **Permessi del bot** (OAuth2 → URL Generator, scope `bot` + `applications.commands`):
   `Manage Channels`, `Manage Roles`, `Manage Nicknames`, `Manage Messages`, `View Channels`, `Send Messages`,
   `Embed Links`, `Attach Files`, `Read Message History`, `Moderate Members`, `Kick Members`, `Ban Members`.
3. **Posizione del ruolo del bot**: deve stare sopra i ruoli che deve assegnare/rimuovere (accesso assistenza,
   ruoli iniziali, verificato, streamer) e sopra i membri di cui deve cambiare il nickname.
4. Registra l'ID del server in `DISCORD_GUILD_ID`; il bot registra automaticamente i comandi slash all'avvio.

### Canali e ruoli da creare

| Cosa | Dove si configura |
|---|---|
| Categorie Discord dei ticket (`Ticket Generale`, `Ticket Fazioni`, …) | `/admin/discord/tickets` → campo *ID canale categoria Discord* per ogni categoria |
| Canale pannello ticket | `/admin/discord/tickets` → *Pannello di apertura* |
| Ruoli supporto/staff per categoria | `/admin/discord/tickets` → *Ruoli supporto / Ruoli staff* |
| Canale benvenuto, uscite, regolamento, ruolo verificato, ruoli iniziali | `/admin/discord/welcome` |
| Canale `#accesso-assistenza`, ruolo `ACCESSO ASSISTENZA`, canali da rendere visibili | `/admin/discord/access-control` |
| Canale log e log moderazione | `/admin/discord/modules` → *Canali di log* |
| Canale notifiche live Twitch | `/admin/discord/streamers` |
| Canale contatore membri, formato e frequenza | `/admin/discord/configuration?tab=contatore` |
| Sfondo, logo, testi e posizioni card di benvenuto | `/admin/discord/configuration?tab=benvenuto` |
| Ruoli → prefissi nickname | `/admin/discord/roles` |

**Canali di log**: si impostano da `/admin/discord/modules` (card *Canali di log*). Il canale di moderazione, se
vuoto, usa il canale di log generale. I campi corrispondenti sono `log_channel_id` e `mod_log_channel_id` in
`discord_guilds`.

## 6. Moduli

Tutti i moduli sono indipendenti e attivabili da `/admin/discord/modules`:
`tickets`, `welcome`, `support`, `partnership`, `factions`, `activities`, `validation`, `ssteam`, `donations`,
`streamers`, `roles`, `nicknames`, `logging`, `moderation`, `automations`, `access_control`.

La configurazione è letta dal database con cache di 5 secondi: una disattivazione ha effetto immediato sul bot.
Per aggiungere un modulo: nuova chiave in `MODULE_LABELS` (`src/lib/format.ts`), eventuale gestione in
`src/server/bot/<modulo>.ts` e aggancio degli eventi in `bot/index.ts`. Nessuna modifica al sistema centrale.

## 7. Ticket

- Apertura con menu categoria → eventuale selezione motivazione → modal con i campi configurati
  (massimo 5 campi per modal: limite Discord).
- Numero progressivo univoco, canale privato con permessi per proprietario, ruoli supporto/staff e bot.
- Pulsanti: Claim, Unclaim, Chiudi (con motivo), Riapri, Trascrizione, Aggiungi/Rimuovi utente.
- Menu: priorità, trasferimento reparto (sposta il canale e aggiorna i permessi).
- Chiusura: trascrizione HTML salvata in database e inviata al canale di log, DM al proprietario, canale archiviato.
- Stati: `OPEN`, `IN_PROGRESS`, `WAITING_USER`, `WAITING_STAFF`, `RESOLVED`, `CLOSED`.
- Categorie e moduli disattivati non aprono nuovi ticket.

## 8. Accesso assistenza

- Messaggio permanente con pulsante → modulo configurabile (domande illimitate, 5 per passaggio; il pulsante
  *Continua* apre il passaggio successivo).
- Discord ID e nome Discord sono acquisiti automaticamente.
- Verifiche: campi obbligatori, richiesta duplicata nella finestra configurata, ruolo già presente.
- Solo il bot assegna il ruolo; un'assegnazione manuale senza richiesta approvata viene annullata e registrata.
- Revoca/ripristino dal pannello (accodati al bot) e revoca automatica con regole `ROLE_MISSING`.
- Ogni esito è salvato in `access_requests` con ruolo assegnato, errori e storico revoche.

## 8 bis. Configurazione Discord (`/admin/discord/configuration`)

Tutte le impostazioni del server sono in un'unica sezione con schede:

| Scheda | Contenuto |
|---|---|
| Generale | Server collegato, snapshot ruoli/canali, stato contatore e card |
| Contatore membri | Canale, formato (`{count}`), intervallo, ultimo aggiornamento ed errori |
| Benvenuto | Sfondo (URL o upload), logo, colori, dimensioni e posizioni, testi, anteprima PNG |
| Gerarchia ruoli | 43 incarichi ufficiali con persona, ruolo Discord, livello, priorità |
| Ruoli Discord | Snapshot dei ruoli reali (nome, ID, colore, posizione, membri) |
| Canali Discord | Snapshot dei canali (nome, ID, tipologia, categoria, funzione) |
| Categorie ticket | Destinazione Discord ufficiale per ogni categoria |
| Permessi ticket | 11 permessi indipendenti per categoria e per ruolo |
| Automazioni | Regole nickname e stato dei moduli |
| Log configurazione | Audit delle modifiche con valore precedente e nuovo |
| Stato bot | Heartbeat, latenza, ultimi comandi accodati |

### Contatore membri

Canale iniziale `1579487314088829004`, formato `ᴍᴇᴍʙʀɪ - {count}`.
Il numero è `guild.memberCount` di Discord e comprende gli eventuali bot. Il nome viene aggiornato solo se il valore
cambia, con intervallo minimo di 300 secondi (limite Discord di 2 rinomine ogni 10 minuti) e backoff sugli errori.

### Benvenuto grafico

La card PNG è generata con `@napi-rs/canvas` (sfondo, avatar, nome, icona server, numero membro, testi) e allegata
al messaggio nel canale `1579487314088829007`. L'anteprima è disponibile in `?tab=benvenuto` (endpoint
`/api/discord/welcome-card`, autenticato). Le immagini caricate finiscono in `public/welcome/` (max 5 MB).

### Ruoli e canali reali

Il bot sincronizza ruoli e canali in `discord_role_snapshots` e `discord_channel_snapshots` (all'avvio, ogni 10 minuti
e su richiesta). Il pannello legge solo lo snapshot: il token Discord resta nel processo bot.

### Categorie ticket ufficiali

| Categoria | ID Discord |
|---|---|
| SUPPORTO | 1579487313103290419 |
| DONAZIONI | 1579487313103290422 |
| PARTNER | 1579487313103290424 |
| STREAMER | 1579487313103290425 |
| TICKET ATTIVITÀ | 1579487313103290426 |
| TICKET FAZIONE | 1579487313267007498 |
| TICKET CONVALIDA | 1579487313267007500 |
| TICKET SS TEAM | 1579487313267007501 |

### Permessi per categoria

Se una categoria ha almeno un ruolo configurato, solo quei ruoli possono aprire, vedere, rispondere, prendere in
carico, chiudere, riaprire, trascrivere, aggiungere partecipanti, cambiare priorità o archiviare. Senza permessi
espliciti valgono i ruoli supporto/staff della categoria. Owner del server e chi ha *Gestisci canali* mantengono
accesso amministrativo.

## 9. Nickname automatici

Il bot reagisce a `guildMemberUpdate` solo se i ruoli sono cambiati e se esiste una regola attiva.
Priorità più alta vince; eccezioni escluse; prefissi noti rimossi per evitare accumuli; limite 32 caratteri;
ripristino del nickname precedente alla rimozione del ruolo (se abilitato). Ogni tentativo è in `nickname_changes`
con esito ed eventuale errore (permessi mancanti, ruolo superiore al bot).

## 10. Log e audit

`log_entries` raccoglie: `TICKET`, `STAFF`, `USER`, `SYSTEM`, `MODERATION`, con `eventId` univoco, operatore,
utente, descrizione e metadati. Filtri per tipo, modulo, testo e intervallo di date; esportazione CSV autorizzata.
Gli eventi importanti vengono anche inviati al canale di log configurato.

## 11. Sicurezza

- Token Discord solo nel processo bot (`DISCORD_TOKEN` mai esposto al browser).
- Password pannello con scrypt + salt; sessioni con token casuale salvato come hash, cookie `httpOnly`/`sameSite`.
- Permessi verificati nel backend in ogni pagina (`requireUser`) e in ogni server action (`assertPermission`).
- Il ruolo di accesso è assegnato esclusivamente dal bot.
- Retry con backoff sulle operazioni Discord e coda comandi con esito tracciato.

## 12. Backup

```bash
npm run db:backup      # pg_dump in backups/riverside-<timestamp>.sql
```

Richiede `pg_dump` nel PATH. Pianificare un backup giornaliero e conservarlo fuori dal server.

## 13. Comandi slash

| Comando | Funzione |
|---|---|
| `/ticket-panel` | Pubblica il pannello ticket nel canale corrente |
| `/access-panel` | Pubblica il modulo di accesso assistenza |
| `/warn`, `/warns`, `/warn-remove` | Gestione warn con casi numerati |
| `/note` | Nota amministrativa |
| `/stream-check` | Controllo immediato delle dirette Twitch |
| `/discord-status` | Stato bot, ticket, live e accessi |

## 14. Struttura

```
bot/index.ts                  processo bot (eventi, heartbeat, code)
src/server/bot/*              moduli: tickets, welcome, access, nicknames, streamers, moderation, commands
src/app/admin/discord/*       pannello web (dashboard, ticket, accessi, ruoli, streamer, moduli, log, staff)
src/app/api/logs/export       esportazione CSV autorizzata
prisma/schema.prisma          schema condiviso
scripts/dev-db.ts             PostgreSQL locale opzionale
scripts/backup.ts             pg_dump
```

## 10. Server Riverside RP (configurazione applicata)

Le credenziali e gli ID del server stanno in `.env` (non versionato): `DISCORD_TOKEN`,
`DISCORD_GUILD_ID`, `DISCORD_CLIENT_ID`, `DISCORD_FOUNDER_ID`, `VERIFIED_ROLE_ID`,
`WHITELIST_ROLE_ID`, `LOG_CATEGORY_ID`, `DISCORD_INVITE_URL`.

| Elemento | ID |
| --- | --- |
| Server | `1579487311966773278` |
| Ruolo Verificato | `1579594814410850364` |
| Ruolo Cittadino (whitelist) | `1579487311996002326` |
| Categoria log bot | `1579487317335478409` |
| Canale contatore membri | `1579487314088829004` |
| Canale benvenuto | `1579487314088829007` |

`npm run discord:check` verifica via REST token, presenza del bot, ruoli, canali e permessi.
`npm run discord:logs` crea i cinque canali di log nella categoria (`log-ticket`, `log-staff`,
`log-utenti`, `log-sistema`, `log-moderazione`); il bot li crea comunque da solo all'avvio.
`npm run bootstrap` applica ruolo verificato, categoria log, fondatore, associazione gerarchia
e permessi ticket (da eseguire dopo la prima sincronizzazione del bot).
`npm run discord:intents` indica quali intent privilegiati sono abilitati.

### Intent richiesti

Nel Developer Portal (Applications → Riverside → Bot → Privileged Gateway Intents) deve essere
attivo **Server Members Intent**: senza di esso il login fallisce con `Used disallowed intents`.
Il Message Content Intent non è necessario e non viene richiesto dal bot.

## 11. Gestionale unificato (Riverside RP Management)

Un solo pannello (`/admin`) per sito e Discord: un database, un'anagrafica, un RBAC, un archivio log.

- **Anagrafica centrale** `Member`: Discord ID/username/avatar, Steam Hex/ID, nome e cognome IC, stato whitelist e verifica, ruoli gestionali, richieste, candidature, appuntamenti, ticket, storico, ultimo accesso. Il bot crea/aggiorna il profilo su ingresso, verifica e accesso assistenza; gli account pannello si collegano per `discordId`.
- **Ruoli gestionali** `/admin/roles`: ruolo Discord collegato, livello, colore, ereditarietà, permessi sito, permessi Discord, sezioni, membri e storico. Eliminare un ruolo gestionale non tocca il ruolo Discord.
- **RBAC** `/admin/permissions`: catalogo permessi `site.*`, `discord.*`, `admin.*`, matrice ruoli, eccezioni individuali ALLOW/DENY. Verifica nel backend su pagine e server action; nessuno può concedere permessi che non possiede.
- **Sincronizzazione**: assegnazione dal sito → coda `BotCommand` → ruolo Discord; modifica su Discord → il bot aggiorna il profilo e i permessi (solo ruoli collegati), senza cicli perché le assegnazioni sono idempotenti.
- **Ticket** `/admin/tickets`: tutte le categorie con filtri, claim e chiusura sincronizzati sul canale Discord; visibilità limitata alle categorie dei ruoli gestionali collegati.
- **Automazioni** `/admin/automations`: regole QUANDO/ALLORA (ruoli, nickname, messaggi, profilo, stato candidatura, notifiche, log) eseguite dal bot.
- **Log** `/admin/logs`: origine (sito/Discord/bot), operatore, utente, prima/dopo, esito, filtri ed export CSV. Solo aggiunta.
- **Integrazioni** `/admin/integrations`: stato bot/database/coda, scan conflitti, ruoli non collegati, canali mancanti, utenti non sincronizzati, retry e risoluzione manuale dei conflitti.

Comandi utili: `npm run bootstrap` (preset ruoli gestionali, profilo founder, gerarchia e permessi ticket), `npm run discord:check`, `npm run discord:logs`.
