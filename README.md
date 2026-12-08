# RIVERSIDE RP — Portale gestionale

Portale completo per la community FiveM **Riverside RP**: sito pubblico, autenticazione Discord OAuth2, verifica membri, background RP, whitelist, candidature ai bandi, appuntamenti EMS/LSPD e pannello amministrativo con permessi verificati lato server.

---

## Stack

| Area | Tecnologia |
| --- | --- |
| Framework | Next.js 15 (App Router, Server Actions) |
| UI | React 19, TypeScript, Tailwind CSS 3, componenti scritti a mano |
| Database | Prisma ORM — SQLite in sviluppo, PostgreSQL in produzione |
| Auth | Discord OAuth2 (implementazione propria, sessioni DB revocabili) |
| Bot Discord | REST API (`fetch`), nessuna dipendenza da discord.js |
| Validazione | Zod + controlli applicativi lato server |

Nessun dato è finto: tutte le pagine leggono e scrivono sul database. Le credenziali vivono solo nelle variabili d'ambiente lato server.

---

## Requisiti

- Node.js 20 o superiore
- npm 10 o superiore
- (Produzione) un database PostgreSQL
- Un'applicazione Discord con OAuth2 e, per la verifica automatica, un bot sul server

---

## Avvio rapido (sviluppo)

```bash
# 1. Installa le dipendenze
npm install

# 2. Copia la configurazione
cp .env.example .env      # su Windows: copy .env.example .env

# 3. Prepara il database SQLite e popola i dati iniziali
npm run db:push
npm run db:seed

# 4. Avvia il server di sviluppo
npm run dev
```

Il portale sarà disponibile su `http://localhost:3000`.

### Login di test (solo sviluppo)

Con `ALLOW_DEV_LOGIN=true` nel `.env` compare il pulsante **Entra come Founder (dev)** nella pagina `/login`.

- Crea un utente fittizio con Discord ID `100000000000000001`.
- Assegna il ruolo Founder se quell'ID è presente in `FOUNDER_DISCORD_IDS`.
- Il login di test è **bloccato in produzione**, indipendentemente dal valore della variabile.

Per provarlo, imposta in `.env`:

```env
ALLOW_DEV_LOGIN=true
FOUNDER_DISCORD_IDS=100000000000000001
```

---

## Variabili d'ambiente

Tutte le variabili sono documentate in `.env.example`. Le più importanti:

### Core

| Variabile | Descrizione |
| --- | --- |
| `APP_URL` | URL pubblico del portale (usato in redirect e link Discord). |
| `SESSION_SECRET` | Segreto per l'hashing dei token di sessione. Genera un valore lungo e casuale. |
| `DATABASE_URL` | Connessione database. |
| `DATABASE_PROVIDER` | `sqlite` o `postgresql` (usato dagli script di switch). |

### Discord OAuth2

Crea un'applicazione su <https://discord.com/developers/applications>:

1. **OAuth2 → General**: aggiungi il redirect `https://TUO-DOMINIO/api/auth/discord/callback` (in locale `http://localhost:3000/api/auth/discord/callback`).
2. Copia **Client ID** e **Client Secret** in `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET`.
3. Scope richiesti: `identify email guilds` (configurabili con `DISCORD_OAUTH_SCOPES`).

### Bot Discord (verifica membri e DM)

1. **Bot → Add Bot** e copia il token in `DISCORD_BOT_TOKEN`.
2. Abilita gli **intent** necessari e invita il bot sul server.
3. Inserisci `DISCORD_GUILD_ID` (ID del server).
4. `DISCORD_REQUIRED_ROLE_IDS`: ruoli che un membro deve possedere per risultare verificato (separati da virgola, opzionale).
5. `DISCORD_MEMBER_ROLE_ID`: ruolo assegnato automaticamente ai verificati (opzionale).
6. `FOUNDER_DISCORD_IDS`: Discord ID che ricevono il ruolo Founder al primo login.

Senza `DISCORD_BOT_TOKEN` e `DISCORD_GUILD_ID` la verifica automatica non può funzionare: lo stato viene impostato a `FAILED` con un messaggio esplicito, invece di simulare un successo.

### Webhook Discord

`DISCORD_WEBHOOK_ADMIN`, `..._APPLICATIONS`, `..._WHITELIST`, `..._EMS`, `..._LSPD`.

Se un webhook non è configurato, l'invio viene registrato come `SKIPPED` nel log notifiche. I token e gli URL dei webhook restano esclusivamente lato server.

### Community e storage

| Variabile | Descrizione |
| --- | --- |
| `DISCORD_INVITE_URL` | Invito al server mostrato nel sito. |
| `CONTACT_EMAIL` | Email di contatto pubblica. |
| `INSTAGRAM_URL`, `TIKTOK_URL`, `YOUTUBE_URL`, `TWITCH_URL` | Link social opzionali. |
| `UPLOAD_DIR` | Cartella degli allegati (default `storage/uploads`). |
| `MAX_UPLOAD_MB` | Dimensione massima per allegato. |

### Sicurezza

| Variabile | Descrizione |
| --- | --- |
| `ALLOW_DEV_LOGIN` | Abilita il login di test **solo** in development. |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX` | Finestra e numero massimo di richieste per il rate limiting. |

---

## Script npm

| Comando | Funzione |
| --- | --- |
| `npm run dev` | Server di sviluppo. |
| `npm run build` | Build di produzione (genera il client Prisma e compila Next). |
| `npm start` | Avvia la build di produzione. |
| `npm run db:push` | Applica lo schema al database. |
| `npm run db:seed` | Popola permessi, ruoli, regolamento, bandi, disponibilità e notizie. |
| `npm run db:reset` | Ricrea il database da zero e lo ripopola. |
| `npm run db:studio` | Apre Prisma Studio. |
| `npm run db:use-sqlite` | Passa il provider Prisma a SQLite. |
| `npm run db:use-postgres` | Passa il provider Prisma a PostgreSQL. |

---

## Struttura del progetto

```
app/
  (site)/            Pagine pubbliche (home, chi siamo, regolamento, bandi, novità, contatti, login)
  dashboard/         Area utente (profilo, background, whitelist, candidature, appuntamenti, notifiche, impostazioni)
  admin/             Pannello staff (utenti, background, whitelist, candidature, bandi, appuntamenti,
                     regolamento, ruoli, notifiche, log, ricerca globale, impostazioni)
  actions/           Server Actions (auth, profilo, background, whitelist, candidature, appuntamenti, admin…)
  api/               Route handler (OAuth, upload, download file, export CSV, health)
components/
  ui/                UI kit (button, card, form, table, layout…)
  site/              Componenti del sito pubblico
  dashboard/         Componenti dell'area utente
  admin/             Componenti del pannello staff
lib/                 Logica condivisa (db, auth, discord, notifiche, audit, rate limit, validazione…)
prisma/              Schema e seed
storage/uploads/     Allegati caricati (non versionati)
```

---

## Ruoli e permessi

I ruoli previsti dal seed:

**Founder · Co-Founder · Management · Responsabile Whitelist · Responsabile Bandi · Responsabile EMS · Responsabile LSPD · Responsabile Staff · Staff · Utente**

- Ogni pagina e ogni Server Action verifica i permessi **lato server** (`requirePermission` / `assertPermission`).
- La navigazione del pannello admin è filtrata in base ai permessi effettivi.
- Founder e Co-Founder hanno tutti i permessi; il ruolo Founder è protetto da rimozioni accidentali.
- I ruoli possono essere mappati sui ruoli Discord in **Admin → Ruoli**.
- Le modifiche ai permessi sono registrate nel registro operazioni.

---

## Flussi principali

- **Registrazione**: login Discord → creazione utente → verifica presenza sul server → notifica staff.
- **Background RP**: questionario a step con autosalvataggio → invio solo dopo la verifica Discord → revisione staff con note e storico versioni.
- **Whitelist**: questionario configurabile + accettazione regolamento + Steam Hex obbligatorio → correzione automatica/punteggio → revisione → numerazione pratica → notifiche.
- **Candidature ai bandi**: 20 bandi con questionari dedicati, bozze con autosalvataggio, allegati validati, numerazione automatica, limiti posti, storico e note interne.
- **Appuntamenti EMS/LSPD**: slot calcolati dalle disponibilità, nessuna sovrapposizione, conferma/annullamento staff, notifiche.
- **Notifiche Discord**: embed professionali per registrazione, verifica, background, whitelist, candidature e appuntamenti, con log degli esiti.

---

## Sicurezza

- Sessioni memorizzate come hash SHA-256 in cookie `httpOnly`; revoca singola o totale dalla dashboard.
- Protezione CSRF tramite le Server Actions di Next e controllo dell'origine sulle API.
- Validazione input con Zod e controlli applicativi; query parametrizzate da Prisma (anti SQL injection).
- Upload con controllo MIME, dimensione e firma del file; download protetto con verifica proprietà/permessi.
- Rate limiting sulle operazioni sensibili.
- Audit log immutabile delle azioni amministrative.
- Nessun segreto esposto al client: token e webhook sono letti solo lato server.

---

## Passare a PostgreSQL (produzione)

1. Assicurati di avere un database PostgreSQL raggiungibile.
2. Aggiorna `.env`:

   ```env
   DATABASE_URL="postgresql://utente:password@host:5432/riverside?schema=public"
   DATABASE_PROVIDER=postgresql
   ```

3. Passa il provider Prisma e rigenera:

   ```bash
   npm run db:use-postgres
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```

> Lo schema usa tipi portabili e serializza i dati strutturati in campi `String` (JSON), così funziona sia su SQLite sia su PostgreSQL.

### Deploy

```bash
npm install
npm run db:use-postgres   # se in produzione con PostgreSQL
npm run build
npm start
```

Imposta `APP_URL` e il redirect OAuth sul dominio reale, imposta `ALLOW_DEV_LOGIN=false` e un `SESSION_SECRET` robusto. Servi l'app dietro HTTPS.

---

## Health check

`GET /api/health` restituisce lo stato applicativo e del database, utile per monitoraggio e load balancer.

---

## Note

- La directory `botdiscord/` è un progetto separato e non fa parte del portale Next.
- Per qualsiasi modifica alle credenziali: aggiorna `.env` e riavvia il server.
