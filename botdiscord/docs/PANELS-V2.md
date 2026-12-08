# Pannelli Discord · Components V2 (Riverside RP)

Questa è la base del **Panel Studio**: un design system unico per tutti i pannelli pubblici del bot,
costruito sui nuovi **Discord Components V2** (`MessageFlags.IsComponentsV2`).

## FASE 1 — Inventario

| Pannello / messaggio | Funzione | Stato |
|---|---|---|
| Pannello ticket | `src/server/bot/tickets.ts` → `postTicketPanel` | ✅ migrato V2 |
| Pannello accesso assistenza | `src/server/bot/access.ts` → `postAccessPanel` | ✅ migrato V2 |
| Pannello modulo assistenza | `src/server/bot/assistance.ts` → `postAssistancePanel` | ✅ migrato V2 |
| Pannello bandi e candidature | `src/server/bot/bandi.ts` → `postBandoPanel` | ✅ migrato V2 |
| Pannello appuntamenti EMS/LSPD/Governo | `src/server/bot/appointments.ts` → `postAppointmentPanel` | ✅ migrato V2 |
| Pannello recensioni staff | `src/server/bot/staff-reviews.ts` → `postStaffReviewPanel` | ✅ migrato V2 |
| Pannello verifica account | `src/server/bot/verification.ts` → `postVerificationPanel` | ✅ migrato V2 |
| Messaggio di benvenuto + card PNG | `src/server/bot/welcome.ts` | ⏳ da migrare |
| Messaggio di controllo dentro i ticket | `src/server/bot/tickets.ts` | ⏳ da migrare |
| Notifiche staff / DM ticket | `tickets.ts`, `assistance.ts` | ⏳ da migrare |
| Messaggio live Twitch (edit continuo) | `src/server/bot/streamers.ts` | ⏳ da migrare |
| Log canali Discord | `src/server/bot/logger.ts` | ⏳ da migrare |

## FASE 2 — Design system

File: `src/server/bot/ui.ts`.

| Helper | Uso |
|---|---|
| `panel({ title, description, accentColor, thumbnailUrl, imageUrl })` | Container brandizzato con heading, descrizione e immagine opzionale |
| `appendFooter(container, label)` | Aggiunge footer brandizzato in fondo (da chiamare per ultimo) |
| `text(content)` | Blocco di testo markdown |
| `heading(title)` | Titolo `## …` |
| `subtext(content)` | Riga piccola `-# …` |
| `separator(large?)` | Divisore orizzontale |
| `buttonRow(...buttons)` | Action row di pulsanti |
| `selectRow(select)` | Action row con menu a tendina |
| `v2Message(container)` | Payload pronto per `channel.send` / `message.edit` |
| `v2Ephemeral(container)` | Risposta effimera alle interazioni |
| `notice(body, { title, tone })` | Messaggio di servizio breve (info/success/warning/danger) |
| `clamp(value, max)` | Troncamento sicuro dei testi |

Regole del design system:

- colore accento predefinito `BRAND_COLOR` (`0x4d7cf0`);
- titolo con heading `##`, sezioni con `###`;
- footer discreto con `-# Riverside RP · …`;
- i testi vengono troncati per rispettare il limite di 4000 caratteri per messaggio;
- i messaggi V2 **non** usano `content`/`embeds`: tutto vive dentro il `ContainerBuilder`.

## FASE 3 — Primi pannelli

I sette pannelli pubblici in tabella sono stati riscritti con il design system. Per aggiornarli su Discord
si ripubblicano dal pannello web (stesse pagine di prima: Ticket, Bandi, Modulo assistenza, Accesso, ecc.)
oppure con i comandi slash già registrati (`/ticket-panel`, `/access-panel`, `/assistance-panel`, …).

Il pannello **Supporto Globale** usa un banner dedicato (`public/panels/supporto-globale.png`,
generato da `npm`-script `scripts/make-panel-banner.ts`) inviato come allegato e referenziato con
`attachment://supporto-globale.png` nella MediaGallery. La ripubblicazione **modifica il messaggio
esistente** invece di crearne uno nuovo, così ID, pin e link restano invariati. Le voci del menu a
tendina mostrano l'emoji della categoria (`TicketCategory.emoji`, con fallback predefinito per chiave).

### Canale in sola lettura

`src/server/bot/channel-guard.ts`:

- `lockPanelChannel(channel)` applica gli overwrite (nega la scrittura a `@everyone` e a tutti i ruoli
  che la consentono) e aggiunge un'eccezione esplicita per il bot;
- `enforceReadonlyChannel(message)` cancella ogni messaggio scritto da utenti, staff o altri bot nel
  canale del pannello. Serve perché gli amministratori bypassano gli overwrite di Discord: senza la
  cancellazione lato bot potrebbero comunque scrivere.

Il canale del pannello ticket viene bloccato automaticamente a ogni pubblicazione/ripubblicazione.

### Categorie mostrate nel pannello

La selezione è persistita in `ModuleConfig.settings` del modulo `tickets`:

```json
{ "panelCategoryKeys": ["generale", "partner"] }
```

`postTicketPanel` usa questa lista come default; un comando può comunque passare `categoryKeys`
espliciti. Per cambiare le voci del menu basta aggiornare `panelCategoryKeys` e ripubblicare.

### DM in Components V2

Tutti i messaggi privati del bot (apertura/chiusura ticket, assistenza, accesso, whitelist,
candidature, appuntamenti) sono stati convertiti da embed classici a container Components V2,
con lo stesso design system dei pannelli pubblici.

## Prossimi passi

1. Migrare benvenuto, messaggi interni ai ticket, notifiche staff e log.
2. Aggiungere al pannello web una pagina **Studio pannelli** con anteprima live e pubblicazione per canale.
3. Salvare nel database template modificabili (testi, immagini, pulsanti) per non toccare il codice.
