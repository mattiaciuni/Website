# Riverside Hub — Stato operativo

- Discord: `1579487311966773278 / 1579903549519696014 / 1579923036545622187`.
- Web locale: `http://localhost:3000/admin/hub`. Entrambi usano PostgreSQL e i modelli Prisma esistenti.
- Il pannello pubblico apre sessioni effimere personali. Le sessioni durano 12 minuti, sono limitate in memoria e non sopravvivono al riavvio; i pulsanti del messaggio pubblico continuano a funzionare. I ruoli vengono riletti prima delle operazioni.

## Dove sono le funzionalità

| Area | Moduli riutilizzati e operazioni |
|---|---|
| Player / My Riverside | Profilo, stato verifica/whitelist, modulo whitelist, ticket personali, ticket di convalida, assistenze, notifiche, valutazioni e richieste recenti. |
| Support | Menu categorie, modulo assistenza, accesso assistenza, canali ticket privati e conversazioni esistenti. |
| Staff | Ticket per reparto, presa in carico e chiusura, coda assistenza, convocazioni immediate, ricerca, registro attenzionati in lettura e riepilogo valutazioni per i ruoli autorizzati. |
| Creator | Ticket Streamer condizionato al ruolo live configurato nel Panel Studio. Nessun bypass staff implicito. |
| Organization | Anagrafica `Faction`, limitata al responsabile registrato. |
| Justice | Storico personale dei provvedimenti Discord, con identificativo e tipo. Le motivazioni interne non vengono riportate. |
| Whitelist | Modulo a due passaggi; decisioni, voce bianca, ruoli e notifiche attraverso il servizio condiviso con il web; forum riservato e pannello operatore. |

Il primo rilascio non implementa procedure strutturate complete per rimborsi, permadeath, esito azioni, ricorsi/sban, richiami fazione o integrazione esecutiva FiveM. Le convalide disponibili sono quelle del flusso ticket esistente. Programmazione/presenze delle convocazioni, configurazione dei template di tutti i DM e replica di tutte le azioni web/Discord richiedono ulteriore implementazione.

## File di riferimento

Analisi: `prisma/schema.prisma`, `bot/index.ts`, `src/lib/auth.ts`, `src/lib/permissions.ts`, `src/server/ticket-access.ts`, `src/server/bot/{commands,tickets,ticket-permissions,assistance,access,staff-reviews,bandi,appointments,verification,roles,assets}.ts`, `src/server/whitelist.ts`, pagine admin dei moduli corrispondenti.

Nuovi servizi e interfacce: `src/lib/hub-template.ts`, `src/server/{hub-access,hub-records,hub-web}.ts`, `src/server/bot/{hub,hub-panel,hub-notifications,whitelist-panel}.ts`, `src/app/admin/hub/page.tsx`, `src/app/admin/hub/actions.ts`, `src/lib/whitelist-discord.ts`. Asset: `public/panels/riverside-hub.png` e `public/panels/modulo-whitelist.png`. Script: `scripts/{import-hub-legacy,configure-hub-access,test-hub,make-panel-banner}.ts`.

## Inventario e migrazione

Verificati 18 canali, incluso il vocale. Non sono stati rilevati webhook nei canali al momento dell’inventario. Sono indicizzati 34 riferimenti ai messaggi Discord originali, cinque collegati a richieste `AssistanceRequest` preesistenti. Una seconda esecuzione non ha creato duplicati. I riferimenti senza collegamento restano da verificare: gli ID dei messaggi sono noti, ma nel campione i contenuti dei messaggi utente non erano disponibili al bot. Il processo non interpreta un messaggio come approvazione, perdita economica o sanzione senza verifica.

| Canale | Destinazione / stato |
|---|---|
| PANNELLO-RIVERSIDE | Pannello persistente Hub. |
| COMANDI-STAFF | Comandi storici conservati; azioni Hub implementate accessibili da Staff Control. |
| TICKET, CONVALIDE | Ingresso Hub e gestione sul database Ticket esistente; pannelli precedenti conservati. |
| MODULI-ASSISTENZA, MODULO-ASSISTENZA | Modulo/consultazione integrati; il recapito tecnico storico rimane attivo. |
| CHIAMATI-DALLO-STAFF e vocale | Lettura e convocazione immediata dal Hub; canale vocale conservato. |
| RECENSIONI-STAFF | Recensioni storiche e permessi conservati; nuovo feedback ticket separato e privato. |
| ATTENZIONATI-ASSISTENZA | Lettura dei record `CitizenAttention` con permesso dedicato; riferimenti Discord da verificare. |
| RIMBORSI-PLAYER, PERMADEATH-CONFERMATI, PERMABAN, RICHIAMI-FAZIONE, RICHIAMI-E-BAN, ESITO-AZIONI, ESITO-SBAN, RICHIESTA-RIVALUTAZIONE | Canali storici preservati. Registri o procedure non equivalenti non sono stati fusi automaticamente. |

## Pubblicazione e autorizzazioni

1. Applicare gli SQL additivi in `prisma/hub-3.0.sql` e `prisma/whitelist-discord.sql` con `npx prisma db execute --schema prisma/schema.prisma --file <file>`. Generare Prisma, eseguire il build, avviare sito e bot.
2. Nel Panel Studio web, **Pubblica o ripubblica esplicitamente** inizializza il pannello o recupera un messaggio eliminato. **Salva e sincronizza** su un pannello esistente invia una modifica in coda, mantiene identificativo e pin e non richiede un riavvio.
3. I permessi `hub.*` si configurano nel Role Studio. Il bootstrap ha collegato 15 ruoli reali riusando la matrice reparto/azione dei ticket e i ruoli autorizzati dell’assistenza. Le funzioni senza provenienza autorizzativa sicura richiedono un’assegnazione esplicita nella dashboard.
4. Per la whitelist, il dashboard amministrativo permette anche di accodare la sincronizzazione dei due pannelli Discord. I dossier staff sono nel forum `1579921450310303926`; il pubblico non ha accesso via `@everyone`.

### Whitelist

- Modulo giocatore: `1579487314600526030` e pulsante in My Riverside per i verificati non ancora approvati. Lo Steam richiesto è un profilo HTTPS `steamcommunity.com`; non è necessario digitare nome o ID Discord.
- Pannello staff: `1579922293516148897`; forum `1579921450310303926`. Il dossier espone status, risposta completa, voce bianca e comandi di decisione. Il link al thread e, su approvazione, allo screenshot CMD compare nella scheda della pratica web.
- Il profilo, la candidatura, i comandi in coda e il dossier non sono copie indipendenti. La transazione aggiorna anagrafica, esito e coda; il bot gestisce forum, ruoli e notifiche. Le evidenze sono allegate direttamente al thread, con accesso Discord riservato. L’attenzione crea un record interno e non cambia lo stato della whitelist.
- Le decisioni Discord sono riservate al Responsabile Whitelist, ai ruoli Owner già configurati o a chi ha un permesso gestionale esplicito, con accesso effettivo al forum. Il ruolo Staff di Riverside può leggere e rispondere nei dossier; la lettura del forum da sola non concede approvazione o negazione.

Prima di archiviare un canale storico: confrontare tutti i riferimenti con gli originali, verificare gli allegati e le pratiche aperte, individuare dipendenze/automatismi, provare il nuovo flusso con ciascun ruolo e ottenere l’autorizzazione. Solo allora modificare i permessi o archiviare. Nessun canale storico è stato archiviato.

## Verifiche

`npm run test:hub` usa uno schema PostgreSQL isolato `hub_test_*`, inizializzato con `prisma db push --skip-generate`, e verifica permessi/sessioni, sovrapposizione di cambi web/Discord, isolamento delle pratiche, unicità dei feedback, consegna DM e vincoli della whitelist (verifica, duplicati, rimando e voce bianca). Il salvataggio dal Panel Studio è stato provato su Discord: la versione aggiornata ha mantenuto messaggio `1579923036545622187` e pin, poi il footer ufficiale è stato ripristinato dal web. Un thread tecnico senza dati personali ha verificato il messaggio iniziale Components V2 sul forum effettivo ed è stato rimosso. Il progetto non ha un comando lint configurato.

## Bandi Staff, Streamer e moduli community

I bandi dedicati utilizzano le stesse candidature del menu generale, del Creator Center e della dashboard. `scripts/seed-recruitment-bandi.ts` aggiorna i due bandi. L'approvazione Staff concede un permesso individuale di visualizzazione e connessione al vocale `1579487316442087538`; l'esito non assegna ruoli Staff. Le decisioni da web o Discord passano per lo stesso servizio.

Media e Foto Contest consentono pubblicazioni con immagine e didascalia solo dal modulo; le reazioni restano disponibili. Il contest richiede il consenso alla pubblicazione social, che resta gestita dal team. I moduli richiesta ruoli e segnalazione bug inoltrano in privato ai rispettivi canali staff e non assegnano automaticamente ruoli. Il comando interno `POST_COMMUNITY_PANELS` pubblica o aggiorna i quattro pannelli fissati.
