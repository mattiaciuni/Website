# Riverside UI

Riverside Management è uno strumento operativo. La schermata mette prima la decisione da prendere e i dati per prenderla. La direzione visiva riprende la gerarchia di Geist, la densità di Linear e le convenzioni di accessibilità dei dialog di shadcn, con componenti Riverside e primitive native. L'identità tropicale rimane negli asset pubblici e nelle anteprime Discord.

## Inventario e vincoli

Next.js 15 App Router, React 19, TypeScript, CSS, Prisma/PostgreSQL. Le pagine amministrative sono prevalentemente server-rendered; i form mutano dati tramite server action. `requireUser` e `assertPermission` proteggono letture e scritture; i ticket applicano anche la visibilità per categoria. Hub usa ruoli Discord correnti e autorizzazioni per pratica. Sessioni, export CSV, welcome-card e dispatcher bot restano condivisi con i percorsi esistenti.

| Area | Route e flussi da preservare |
|---|---|
| Workspace | Overview, profilo personale, utenti e schede, cittadini e attenzione |
| Operazioni | Whitelist, approvate e dettaglio, background, ticket con viste di categoria, assistenza, convocazioni Hub |
| Roleplay | Bandi, candidature, fazioni, attività, appuntamenti |
| Organizzazione | Ruoli e dettaglio, assegnazioni, responsabili, matrice permessi, staff pannello |
| Discord | Overview bot, ticket legacy e dettaglio, Hub e Panel Studio, bandi, verifica, benvenuto, nickname, ripristino ruoli, controllo accessi |
| Sistema | Registro unificato e registro Discord, configurazioni per schede, moduli, automazioni, integrazioni e sincronizzazione |

Rimborsi strutturati, permadeath, ricorsi e Message Studio centralizzato non sono registri completi presenti nel codice: non pubblicare schermate o comandi fittizi. Il filtro dei log di sistema è distinto dalle notifiche personali del Riverside Hub. La pubblicazione delle modifiche ai pannelli esistenti deve conservare ID, pin e riferimenti.

L'accesso Discord usa `identify` e associa l'ID restituito a un unico account Management attivo già collegato. Non effettua registrazione, collegamento tramite email o assegnazione di ruoli. Usa la stessa sessione dell'accesso locale. Registra l'URI esatto `${APP_URL}/api/auth/discord/callback` nell'applicazione Discord, e configura `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET` in `.env`. Accedi dall'origine `APP_URL` per avviare OAuth.

## Fondazioni

| Token | Scuro | Chiaro |
|---|---|---|
| Pagina / superficie / elevato | `#000 / #0a0a0a / #111` | `#fafafa / #fff / #fff` |
| Hover / selezione | `#171717 / #1a1a1a` | `#f5f5f5 / #eee` |
| Bordo / bordo forte | `#262626 / #383838` | `#e5e5e5 / #c7c7c7` |
| Testo / secondario | `#ededed / #a1a1a1` | `#171717 / #525252` |
| Azione primaria / testo | `#fff / #000` | `#171717 / #fff` |

I token `--ui-*` sono la fonte dei colori; i componenti esistenti consumano alias compatibili. Il testo su superfici selezionate usa un contrasto più alto di `#737373` in tema scuro. Verde, ambra, rosso e blu indicano esiti reali e sono sempre accompagnati da una dicitura. Il viola compare nel marchio. Geist Sans e Geist Mono sono serviti localmente. Titoli 28 px/600, sezioni 16–18 px/550–600, testo 13–14 px, dati secondari 12 px. ID, timestamp tecnici e codici sono monospace; quantità e statistiche hanno cifre tabulari.

Scala 4, 8, 12, 16, 20, 24, 32, 40, 48, 64 px. Raggi: 6 px controlli, 8 px superfici e menu, 12 px dialog, circolare avatar. Ombra leggera solo per contenuti sovrapposti. Transizioni 120–180 ms, disattivate con `prefers-reduced-motion`.

## Pattern

- **Shell**: sidebar 248 px, 56 px in modalità compatta; navigazione filtrata sul server, gruppi richiudibili, breadcrumb, account e ricerca. Su mobile la sidebar è un dialog laterale. Tabelle e registri sfruttano la larghezza; form e impostazioni privilegiano una colonna leggibile.
- **Tabelle**: intestazione neutra, separatori orizzontali, focus sulle azioni, numeri tabulari. Con molte colonne scorre il registro, mai l'intera pagina. Stato vuoto esplicito; ordinamento e paginazione sul server quando il volume lo richiede.
- **Form e finestre**: etichette visibili collegate al controllo, azione primaria unica per flusso. Il dialog nativo gestisce focus ed Escape. Drawer per lettura contestuale; conservare i feedback delle server action. Le azioni irreversibili richiedono un passaggio di conferma dedicato.
- **Ricerca**: risultati distinti fra navigazione e record, caricati a domanda e con gli stessi permessi della pagina. Mantenere i record sensibili fuori dalla cache del browser.
- **Stati**: testo operativo e leggibile, nessuna statistica simulata. Errori di rete distinguibili dagli stati vuoti. Tema scuro/chiaro/sistema è locale al dispositivo.
- **Accessibilità**: focus evidente, struttura semantica, ordine di tabulazione prevedibile, etichette per le azioni a icona; verifica su tastiera e viewport stretto.

Da evitare: gradienti, glassmorphism, glow, hero, decorazioni gaming, card annidate, emoji amministrative, tabelle di soli badge, grafici senza scopo, azioni finte, animazioni a tutta pagina e rebranding dei percorsi esistenti.
