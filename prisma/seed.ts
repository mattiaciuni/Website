import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/* ------------------------------------------------------------------ */
/* PERMESSI E RUOLI                                                    */
/* ------------------------------------------------------------------ */

const PERMISSIONS: { key: string; label: string; group: string }[] = [
  { key: "dashboard.view", label: "Accesso dashboard", group: "Generale" },
  { key: "users.view", label: "Visualizzare utenti", group: "Utenti" },
  { key: "users.manage", label: "Gestire utenti", group: "Utenti" },
  { key: "backgrounds.view", label: "Visualizzare background", group: "Background" },
  { key: "backgrounds.review", label: "Valutare background", group: "Background" },
  { key: "whitelist.view", label: "Visualizzare whitelist", group: "Whitelist" },
  { key: "whitelist.review", label: "Valutare whitelist", group: "Whitelist" },
  { key: "tenders.view", label: "Visualizzare bandi", group: "Bandi" },
  { key: "tenders.manage", label: "Gestire bandi", group: "Bandi" },
  { key: "applications.view", label: "Visualizzare candidature", group: "Candidature" },
  { key: "applications.review", label: "Valutare candidature", group: "Candidature" },
  { key: "appointments.view", label: "Visualizzare appuntamenti", group: "Appuntamenti" },
  { key: "appointments.manage", label: "Gestire appuntamenti", group: "Appuntamenti" },
  { key: "appointments.ems", label: "Appuntamenti EMS", group: "Appuntamenti" },
  { key: "appointments.lspd", label: "Appuntamenti LSPD", group: "Appuntamenti" },
  { key: "regulations.manage", label: "Gestire regolamento", group: "Contenuti" },
  { key: "notifications.view", label: "Log notifiche", group: "Sistema" },
  { key: "roles.manage", label: "Gestire ruoli e permessi", group: "Sistema" },
  { key: "settings.manage", label: "Impostazioni globali", group: "Sistema" },
  { key: "logs.view", label: "Registro operazioni", group: "Sistema" },
  { key: "data.export", label: "Esportazione CSV", group: "Sistema" },
];

const ALL = PERMISSIONS.map((p) => p.key);

const ROLES: {
  key: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem?: boolean;
}[] = [
  {
    key: "FOUNDER",
    name: "Founder",
    description: "Accesso completo alla piattaforma.",
    permissions: ALL,
    isSystem: true,
  },
  {
    key: "CO_FOUNDER",
    name: "Co-Founder",
    description: "Accesso completo tranne la gestione ruoli.",
    permissions: ALL.filter((p) => p !== "roles.manage"),
    isSystem: true,
  },
  {
    key: "MANAGEMENT",
    name: "Management",
    description: "Supervisione operativa di candidature e staff.",
    permissions: [
      "dashboard.view", "users.view", "users.manage", "backgrounds.view", "backgrounds.review",
      "whitelist.view", "whitelist.review", "tenders.view", "tenders.manage", "applications.view",
      "applications.review", "appointments.view", "appointments.manage", "appointments.ems",
      "appointments.lspd", "regulations.manage", "notifications.view", "logs.view", "data.export",
    ],
  },
  {
    key: "WHITELIST_MANAGER",
    name: "Responsabile Whitelist",
    description: "Gestione completa delle richieste whitelist e background.",
    permissions: [
      "dashboard.view", "users.view", "backgrounds.view", "backgrounds.review", "whitelist.view",
      "whitelist.review", "notifications.view", "data.export",
    ],
  },
  {
    key: "TENDER_MANAGER",
    name: "Responsabile Bandi",
    description: "Gestione bandi e candidature alle attività.",
    permissions: [
      "dashboard.view", "users.view", "tenders.view", "tenders.manage", "applications.view",
      "applications.review", "notifications.view", "data.export",
    ],
  },
  {
    key: "EMS_MANAGER",
    name: "Responsabile EMS",
    description: "Gestione appuntamenti e candidature EMS.",
    permissions: [
      "dashboard.view", "users.view", "applications.view", "appointments.view", "appointments.manage",
      "appointments.ems", "notifications.view",
    ],
  },
  {
    key: "LSPD_MANAGER",
    name: "Responsabile LSPD",
    description: "Gestione appuntamenti e candidature LSPD.",
    permissions: [
      "dashboard.view", "users.view", "applications.view", "appointments.view", "appointments.manage",
      "appointments.lspd", "notifications.view",
    ],
  },
  {
    key: "STAFF_MANAGER",
    name: "Responsabile Staff",
    description: "Coordinamento dello staff e delle segnalazioni.",
    permissions: [
      "dashboard.view", "users.view", "users.manage", "whitelist.view", "applications.view",
      "applications.review", "appointments.view", "logs.view",
    ],
  },
  {
    key: "STAFF",
    name: "Staff",
    description: "Accesso in sola lettura alle aree operative.",
    permissions: [
      "dashboard.view", "users.view", "backgrounds.view", "whitelist.view", "applications.view",
      "appointments.view",
    ],
  },
  {
    key: "USER",
    name: "Utente",
    description: "Accesso all'area personale.",
    permissions: ["dashboard.view"],
    isSystem: true,
  },
];

/* ------------------------------------------------------------------ */
/* WHITELIST                                                           */
/* ------------------------------------------------------------------ */

const WHITELIST_QUESTIONS = [
  {
    key: "roleplay",
    question: "Cos'è il Roleplay?",
    helpText: "Descrivi il concetto di interpretazione di un personaggio.",
    correctAnswer:
      "Il Roleplay è l'interpretazione di un personaggio immaginario in un mondo virtuale. Ogni azione deve essere coerente con la storia, la personalità e le conoscenze del personaggio, distinguendo sempre ciò che sa il personaggio (IC) da ciò che sa il giocatore (OOC).",
  },
  {
    key: "fearrp",
    question: "Cos'è il Fear RP?",
    helpText: "Spiega come deve reagire il personaggio davanti a un pericolo.",
    correctAnswer:
      "Il Fear RP è la regola che impone di interpretare la paura per la vita del proprio personaggio. Davanti a un'arma o a una minaccia concreta bisogna collaborare, mantenere la calma e non compiere azioni eroiche irrealistiche.",
  },
  {
    key: "powergaming",
    question: "Cos'è il Powergaming?",
    helpText: "Fai un esempio concreto.",
    correctAnswer:
      "Il Powergaming consiste nell'imporre azioni o esiti al proprio personaggio senza lasciare possibilità di reazione agli altri, oppure nell'interpretare capacità fisiche o conoscenze che il personaggio non possiede.",
  },
  {
    key: "metagaming",
    question: "Cos'è il Metagaming?",
    helpText: "Distingui le informazioni IC da quelle OOC.",
    correctAnswer:
      "Il Metagaming è l'utilizzo di informazioni apprese fuori dal gioco (OOC) per avvantaggiare il proprio personaggio in gioco (IC), ad esempio usare il nome visto in una live o in un canale Discord.",
  },
  {
    key: "failrp",
    question: "Cos'è il Fail RP?",
    helpText: "Indica almeno un comportamento che lo viola.",
    correctAnswer:
      "Il Fail RP è qualsiasi comportamento irrealistico o incoerente con il personaggio e con le regole del server, come correre dopo essere stati feriti gravemente, guidare in modo impossibile o ignorare le conseguenze delle proprie azioni.",
  },
  {
    key: "combatlogging",
    question: "Cos'è il Combat Logging?",
    helpText: "Cosa bisogna fare se si deve uscire dal server?",
    correctAnswer:
      "Il Combat Logging è l'uscita dal server durante una scena attiva o un conflitto per evitare conseguenze. Se è necessario disconnettersi bisogna prima concludere o comunicare la situazione agli altri giocatori.",
  },
  {
    key: "rdm",
    question: "Cos'è il RDM?",
    helpText: "Random Deathmatch.",
    correctAnswer:
      "Il RDM (Random Deathmatch) è uccidere o aggredire un altro personaggio senza un valido motivo di roleplay e senza una scena costruita con interazione e motivazioni coerenti.",
  },
  {
    key: "vdm",
    question: "Cos'è il VDM?",
    helpText: "Vehicle Deathmatch.",
    correctAnswer:
      "Il VDM (Vehicle Deathmatch) è l'utilizzo di un veicolo come arma per investire o uccidere altri personaggi senza un valido motivo di roleplay o senza rispettare le regole della scena.",
  },
  {
    key: "rapina",
    question: "Come bisogna comportarsi durante una rapina?",
    helpText: "Considera sia il rapinatore sia la vittima.",
    correctAnswer:
      "Durante una rapina bisogna rispettare il Fear RP, mantenere una scena realistica, evitare il Powergaming e il valore sproporzionato del bottino, usare /me e /do con coerenza e non interrompere il roleplay con comportamenti OOC.",
  },
  {
    key: "controllo",
    question: "Come bisogna comportarsi durante un controllo di polizia?",
    helpText: "Atteggiamento, documenti e collaborazione.",
    correctAnswer:
      "Durante un controllo di polizia il personaggio deve collaborare, esibire i documenti richiesti, mantenere un atteggiamento coerente e rispettare il Fear RP, senza provocazioni gratuite e senza usare informazioni OOC.",
  },
];

/* ------------------------------------------------------------------ */
/* BANDI                                                               */
/* ------------------------------------------------------------------ */

type QuestionInput = {
  key: string;
  label: string;
  fieldType?: "TEXT" | "TEXTAREA" | "NUMBER" | "URL" | "SELECT" | "CHECKBOX";
  options?: string[];
  placeholder?: string;
  required?: boolean;
};

type TenderInput = {
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  requirements: string;
  slots: number;
  sortOrder: number;
  extraInfo?: string;
  questions: QuestionInput[];
};

const TENDERS: TenderInput[] = [
  {
    slug: "concessionario",
    name: "Concessionario",
    category: "Attività",
    shortDescription: "La vetrina automobilistica di Los Santos: vendita, test drive ed eventi.",
    description:
      "Il Concessionario è il punto di riferimento per l'acquisto di veicoli nuovi e usati. Cerchiamo una gestione capace di garantire un servizio professionale, un listino trasparente e un'esperienza roleplay coinvolgente per ogni cliente, con particolare attenzione alla cura del personale e agli eventi commerciali.",
    requirements:
      "Esperienza nella vendita IC o OOC\nBuona conoscenza del listino veicoli\nDisponibilità di almeno 10 ore settimanali\nOttima capacità di gestione dello staff\nNessuna sanzione grave attiva",
    slots: 2,
    sortOrder: 1,
    extraInfo: "La gestione potrà assumere fino a 4 dipendenti e proporre promozioni approvate dallo staff.",
    questions: [
      { key: "why", label: "Perché vuoi gestire il Concessionario?" },
      { key: "sales_exp", label: "Hai esperienza nella vendita? Descrivila." },
      { key: "employees", label: "Come gestiresti i dipendenti del salone?" },
      { key: "events", label: "Come organizzeresti gli eventi del Concessionario?" },
      { key: "angry_client", label: "Come gestiresti un cliente insoddisfatto dopo un acquisto?" },
    ],
  },
  {
    slug: "armeria-200",
    name: "Armeria 200",
    category: "Attività",
    shortDescription: "Vendita legale di armi, munizioni e accessori con registro obbligatorio.",
    description:
      "L'Armeria 200 è un'attività regolamentata. La gestione deve garantire vendite conformi alle licenze, la tenuta del registro delle armi e un servizio di qualità per cittadini e forze dell'ordine. Ogni transazione deve rispettare le normative cittadine.",
    requirements:
      "Conoscenza della normativa sulle armi\nEsperienza nella gestione di un'attività\nPrecisione nella tenuta del registro\nDisponibilità settimanale costante",
    slots: 1,
    sortOrder: 2,
    questions: [
      { key: "experience", label: "Qual è la tua esperienza con le armi, IC e OOC?" },
      { key: "registry", label: "Come garantiresti la corretta tenuta del registro delle vendite?" },
      { key: "no_license", label: "Un cliente chiede un'arma senza porto d'armi. Come agisci?" },
      { key: "robbery", label: "Come reagiresti a una rapina in armeria rispettando il Fear RP?" },
      { key: "staff", label: "Quante persone vorresti assumere e con quali ruoli?" },
    ],
  },
  {
    slug: "lsc",
    name: "LSC — Los Santos Customs",
    category: "Attività",
    shortDescription: "Elaborazioni, riparazioni e personalizzazioni per ogni veicolo.",
    description:
      "Los Santos Customs è l'officina di riferimento per tuning e personalizzazioni. Cerchiamo una gestione capace di offrire preventivi chiari, tempi di lavorazione realistici e un catalogo di elaborazioni coerente con le regole del server.",
    requirements:
      "Esperienza nel tuning RP\nBuona conoscenza dei veicoli\nCapacità di lavorare in team\nDisponibilità nei weekend",
    slots: 2,
    sortOrder: 3,
    questions: [
      { key: "mechanics", label: "Descrivi la tua esperienza nella meccanica e nel tuning." },
      { key: "quote", label: "Come prepareresti un preventivo per un cliente?" },
      { key: "unsatisfied", label: "Come gestisci un cliente insoddisfatto di un'elaborazione?" },
      { key: "parts", label: "Come organizzeresti l'approvvigionamento dei ricambi?" },
      { key: "team", label: "Come selezioneresti e formeresti i meccanici?" },
    ],
  },
  {
    slug: "ushero",
    name: "Ushero",
    category: "Attività",
    shortDescription: "Noleggio auto di lusso, transfer e servizi premium per la città.",
    description:
      "Ushero offre un servizio di autonoleggio premium: vetture di lusso, transfer per eventi e pacchetti dedicati. La gestione deve mantenere un'immagine elegante, prezzi coerenti e un'assistenza rapida ai clienti.",
    requirements:
      "Ottima capacità relazionale\nEsperienza nel settore dei servizi\nDisponibilità per eventi serali\nNessuna sanzione grave attiva",
    slots: 1,
    sortOrder: 4,
    questions: [
      { key: "why", label: "Perché vuoi gestire Ushero?" },
      { key: "fleet", label: "Come organizzeresti la flotta e la manutenzione dei veicoli?" },
      { key: "pricing", label: "Come definiresti i prezzi del noleggio?" },
      { key: "vip", label: "Come gestiresti un cliente VIP con richieste particolari?" },
      { key: "damage", label: "Un cliente riconsegna l'auto danneggiata. Come procedi?" },
    ],
  },
  {
    slug: "bennys",
    name: "Benny's",
    category: "Attività",
    shortDescription: "Officina storica di Los Santos, specializzata in riparazioni e restyling.",
    description:
      "Benny's è un'officina dal carattere forte, con uno stile urbano e una clientela affezionata. Cerchiamo una gestione in grado di combinare competenza tecnica, prezzi onesti e scene di qualità.",
    requirements:
      "Conoscenza base della meccanica\nEsperienza RP in officina gradita\nDisponibilità pomeridiana\nCapacità di gestione del personale",
    slots: 1,
    sortOrder: 5,
    questions: [
      { key: "why", label: "Cosa ti attrae di Benny's?" },
      { key: "diagnosis", label: "Come gestiresti una diagnosi difficile su un veicolo?" },
      { key: "priority", label: "Come organizzeresti le code di lavoro in officina?" },
      { key: "warranty", label: "Come tratteresti una richiesta di garanzia?" },
      { key: "rp", label: "Descrivi una scena di riparazione che vorresti interpretare." },
    ],
  },
  {
    slug: "bellavue",
    name: "Bellavue",
    category: "Attività",
    shortDescription: "Ristorante e lounge elegante per cene, eventi e serate esclusive.",
    description:
      "Bellavue è un locale raffinato pensato per la clientela più esigente. La gestione dovrà curare cucina, servizio, prenotazioni ed eventi, mantenendo un'atmosfera premium e un roleplay curato.",
    requirements:
      "Esperienza nella ristorazione RP\nCapacità organizzative\nDisponibilità serale\nBuona conoscenza delle norme igieniche IC",
    slots: 1,
    sortOrder: 6,
    questions: [
      { key: "concept", label: "Quale concept vorresti dare a Bellavue?" },
      { key: "menu", label: "Come costruiresti il menù e i prezzi?" },
      { key: "reservation", label: "Come gestiresti le prenotazioni e i tavoli?" },
      { key: "complaint", label: "Un cliente contesta il conto. Come intervieni?" },
      { key: "events", label: "Che tipo di eventi vorresti organizzare?" },
    ],
  },
  {
    slug: "alamo-bar",
    name: "Alamo Bar",
    category: "Attività",
    shortDescription: "Il bar di quartiere: caffè, drink e storie quotidiane.",
    description:
      "L'Alamo Bar è un punto d'incontro informale dove nascono storie e relazioni. Cerchiamo gestori capaci di creare un ambiente accogliente, gestire il personale e animare la vita del quartiere con iniziative semplici ma coinvolgenti.",
    requirements:
      "Esperienza nel settore bar gradita\nDisponibilità pomeridiana e serale\nCapacità di creare roleplay\nGestione economica responsabile",
    slots: 1,
    sortOrder: 7,
    questions: [
      { key: "atmosphere", label: "Che atmosfera vorresti creare all'Alamo Bar?" },
      { key: "staff", label: "Come selezioneresti baristi e buttafuori?" },
      { key: "regulars", label: "Come fidelizzeresti i clienti abituali?" },
      { key: "trouble", label: "Un cliente ubriaco crea problemi. Come intervieni?" },
      { key: "events", label: "Proponi un'iniziativa settimanale per il locale." },
    ],
  },
  {
    slug: "al-dente",
    name: "Al Dente",
    category: "Attività",
    shortDescription: "Cucina italiana autentica nel cuore di Los Santos.",
    description:
      "Al Dente porta la tradizione italiana in città. La gestione dovrà valorizzare cucina, servizio e ospitalità, con particolare attenzione alla qualità delle scene e alla reputazione del ristorante.",
    requirements:
      "Passione per la ristorazione\nEsperienza RP in cucina o sala\nDisponibilità serale\nCapacità di coordinare brigata e sala",
    slots: 1,
    sortOrder: 8,
    questions: [
      { key: "why", label: "Perché vorresti gestire un ristorante italiano?" },
      { key: "menu", label: "Quali piatti proporresti e come li prepareresti in RP?" },
      { key: "brigade", label: "Come organizzeresti cucina e sala?" },
      { key: "critic", label: "Come reagiresti a una recensione negativa?" },
      { key: "special", label: "Descrivi un evento speciale che organizzeresti." },
    ],
  },
  {
    slug: "tabaccaio",
    name: "Tabaccaio",
    category: "Attività",
    shortDescription: "Vendita di prodotti regolamentati, ricariche e piccoli servizi di città.",
    description:
      "Il Tabaccaio è un'attività di prossimità con prodotti regolamentati. La gestione deve garantire rispetto delle norme, controllo dell'età dei clienti e un servizio rapido e cortese.",
    requirements:
      "Precisione e affidabilità\nConoscenza delle regole di vendita\nDisponibilità quotidiana\nNessuna sanzione attiva",
    slots: 1,
    sortOrder: 9,
    questions: [
      { key: "why", label: "Perché vuoi gestire il Tabaccaio?" },
      { key: "minor", label: "Un minorenne tenta di acquistare un prodotto vietato. Come agisci?" },
      { key: "inventory", label: "Come gestiresti magazzino e rifornimenti?" },
      { key: "robbery", label: "Come affronteresti una rapina nel rispetto del Fear RP?" },
      { key: "hours", label: "Come organizzeresti gli orari di apertura?" },
    ],
  },
  {
    slug: "agenzia-immobiliare",
    name: "Agenzia Immobiliare",
    category: "Attività",
    shortDescription: "Compravendita e locazione di immobili, valutazioni e consulenza.",
    description:
      "L'Agenzia Immobiliare gestisce il mercato degli immobili cittadini. Serve professionalità, trasparenza nelle trattative e una rete di contatti solida con proprietari e clienti.",
    requirements:
      "Esperienza nella mediazione immobiliare\nOttime doti comunicative\nDisponibilità flessibile\nConoscenza della mappa e degli immobili",
    slots: 2,
    sortOrder: 10,
    questions: [
      { key: "why", label: "Perché vuoi gestire l'Agenzia Immobiliare?" },
      { key: "valuation", label: "Come valuteresti un immobile?" },
      { key: "negotiation", label: "Come gestiresti una trattativa difficile?" },
      { key: "documents", label: "Quali documenti richiederesti per una compravendita?" },
      { key: "portfolio", label: "Come costruiresti il portafoglio immobiliare dell'agenzia?" },
    ],
  },
  {
    slug: "antineas",
    name: "Antineas",
    category: "Attività",
    shortDescription: "Locale notturno dal carattere alternativo, tra musica e nightlife.",
    description:
      "Antineas è un locale notturno con un'identità forte. La gestione dovrà curare l'atmosfera, la programmazione musicale, la sicurezza e gli eventi, collaborando con DJ e artisti della città.",
    requirements:
      "Esperienza nella gestione di locali\nConoscenza della nightlife RP\nDisponibilità notturna\nCapacità di gestione della sicurezza",
    slots: 1,
    sortOrder: 11,
    questions: [
      { key: "identity", label: "Quale identità vorresti dare ad Antineas?" },
      { key: "music", label: "Come organizzeresti la programmazione musicale?" },
      { key: "security", label: "Come gestiresti la sicurezza durante una serata affollata?" },
      { key: "incident", label: "Scoppia una rissa. Descrivi il tuo intervento." },
      { key: "collab", label: "Con quali attività vorresti collaborare e perché?" },
    ],
  },
  {
    slug: "pawn-shop",
    name: "Pawn Shop",
    category: "Attività",
    shortDescription: "Banco dei pegni: valutazione, acquisto e rivendita di oggetti.",
    description:
      "Il Pawn Shop è un'attività delicata che richiede attenzione alla provenienza degli oggetti e alla normativa cittadina. La gestione deve essere precisa, diffidente verso merce sospetta e trasparente nelle valutazioni.",
    requirements:
      "Conoscenza delle regole sul riciclaggio IC\nCapacità di valutazione degli oggetti\nPrecisione nelle registrazioni\nDisponibilità costante",
    slots: 1,
    sortOrder: 12,
    questions: [
      { key: "valuation", label: "Come valuti un oggetto usato?" },
      { key: "suspicious", label: "Un cliente porta oggetti di dubbia provenienza. Come agisci?" },
      { key: "register", label: "Come terreste traccia di acquisti e vendite?" },
      { key: "stolen", label: "Un oggetto risulta rubato. Qual è la procedura?" },
      { key: "profit", label: "Come imposteresti i margini di guadagno?" },
    ],
  },
  {
    slug: "officina-angels",
    name: "Officina Angels",
    category: "Attività",
    shortDescription: "Officina specializzata in riparazioni rapide e soccorso stradale.",
    description:
      "Officina Angels punta su rapidità e affidabilità, con un servizio di soccorso stradale per tutta la città. Cerchiamo una gestione operativa, capace di coordinare interventi e mantenere un rapporto solido con i clienti.",
    requirements:
      "Esperienza in officina RP\nDisponibilità per chiamate urgenti\nBuona conoscenza della mappa\nCapacità di coordinamento",
    slots: 2,
    sortOrder: 13,
    questions: [
      { key: "why", label: "Perché vuoi gestire Officina Angels?" },
      { key: "rescue", label: "Come organizzeresti il servizio di soccorso stradale?" },
      { key: "emergency", label: "Un cliente è bloccato in una zona pericolosa. Come procedi?" },
      { key: "pricing", label: "Come imposteresti i prezzi degli interventi?" },
      { key: "team", label: "Come formeresti i nuovi dipendenti?" },
    ],
  },
  {
    slug: "bahamas",
    name: "Bahamas",
    category: "Attività",
    shortDescription: "Beach club con eventi, drink e atmosfera da costa.",
    description:
      "Bahamas è il punto di riferimento per feste sulla costa. La gestione dovrà creare eventi memorabili, coordinare staff e sicurezza e mantenere un ambiente elegante ma accessibile.",
    requirements:
      "Esperienza nell'organizzazione eventi\nDisponibilità estiva e serale\nCapacità di gestione del personale\nOttimo sense of humor",
    slots: 1,
    sortOrder: 14,
    questions: [
      { key: "concept", label: "Come immagini una serata perfetta alle Bahamas?" },
      { key: "events", label: "Che eventi proporresti nel primo mese?" },
      { key: "staff", label: "Come organizzeresti staff e sicurezza?" },
      { key: "weather", label: "Come gestiresti un evento rovinato dal maltempo?" },
      { key: "partners", label: "Con chi collaboreresti per promuovere il locale?" },
    ],
  },
  {
    slug: "weed-shop",
    name: "Weed Shop",
    category: "Attività",
    shortDescription: "Attività regolamentata del settore verde, con controllo delle licenze.",
    description:
      "Il Weed Shop è un'attività soggetta a licenza e controlli. La gestione deve rispettare le normative, verificare i clienti autorizzati e mantenere un ambiente sicuro e professionale.",
    requirements:
      "Conoscenza della normativa IC\nPrecisione nel controllo delle licenze\nDisponibilità costante\nNessuna sanzione grave",
    slots: 1,
    sortOrder: 15,
    questions: [
      { key: "license", label: "Come verificheresti la licenza di un cliente?" },
      { key: "supply", label: "Come gestiresti forniture e magazzino?" },
      { key: "security", label: "Come proteggeresti l'attività da rapine e furti?" },
      { key: "regulations", label: "Quali regole imposteresti allo staff?" },
      { key: "rp", label: "Come renderesti interessante il roleplay al banco?" },
    ],
  },
  {
    slug: "ems",
    name: "EMS — Emergency Medical Services",
    category: "Sanità",
    shortDescription: "Il servizio sanitario cittadino: soccorso, cure e prevenzione.",
    description:
      "Gli EMS sono il cuore sanitario di Riverside RP. Cerchiamo professionisti capaci di garantire soccorso rapido, cure realistiche e scene mediche di alta qualità, collaborando con LSPD e altre fazioni.",
    requirements:
      "Nessuna sanzione grave attiva\nBuona conoscenza delle procedure mediche RP\nDisponibilità minima 8 ore settimanali\nCapacità di lavorare sotto pressione\nMicrofono funzionante",
    slots: 4,
    sortOrder: 16,
    extraInfo: "Il reclutamento prevede un colloquio e un periodo di affiancamento con un tutor.",
    questions: [
      { key: "medical_exp", label: "Hai esperienza in ambito sanitario, IC o OOC?" },
      { key: "emergency", label: "Come gestiresti un'emergenza con più feriti?" },
      { key: "patient", label: "Come ti comporteresti con un paziente in stato di shock?" },
      { key: "why", label: "Perché vuoi entrare negli EMS di Riverside RP?" },
      { key: "protocol", label: "Quali sono secondo te le priorità durante un soccorso?" },
    ],
  },
  {
    slug: "lspd",
    name: "LSPD — Los Santos Police Department",
    category: "Giustizia",
    shortDescription: "La polizia cittadina: ordine pubblico, indagini e sicurezza.",
    description:
      "Entrare nell'LSPD significa servire la città con disciplina, professionalità e rispetto delle procedure. Il reparto ricerca agenti capaci di gestire situazioni complesse, collaborare con le altre fazioni e mantenere un elevato standard di roleplay.",
    requirements:
      "Nessuna sanzione grave attiva\nBuona conoscenza del codice penale e delle procedure\nDisponibilità minima 10 ore settimanali\nMicrofono funzionante\nAttitudine al lavoro di squadra",
    slots: 5,
    sortOrder: 17,
    extraInfo: "Il percorso include accademia, esame teorico e affiancamento operativo.",
    questions: [
      { key: "why", label: "Perché vuoi entrare nella Polizia?" },
      { key: "chase", label: "Come gestiresti un inseguimento ad alta velocità?" },
      { key: "search", label: "Come ti comporteresti durante una perquisizione?" },
      { key: "objectives", label: "Quali sono i tuoi obiettivi come agente?" },
      { key: "force", label: "Quando è giustificato l'uso della forza?" },
    ],
  },
  {
    slug: "avvocati",
    name: "Avvocati",
    category: "Giustizia",
    shortDescription: "Studio legale per consulenza, difesa e assistenza ai cittadini.",
    description:
      "Lo studio legale offre assistenza a cittadini e imprese, rappresentandoli nei procedimenti. La gestione deve garantire competenza, riservatezza e un roleplay giudiziario curato.",
    requirements:
      "Conoscenza delle normative cittadine\nOttima capacità argomentativa\nDisponibilità per udienze\nNessuna sanzione grave attiva",
    slots: 3,
    sortOrder: 18,
    questions: [
      { key: "why", label: "Perché vuoi esercitare la professione forense?" },
      { key: "case", label: "Descrivi come prepareresti la difesa di un cliente." },
      { key: "conflict", label: "Come gestiresti un conflitto con un agente in udienza?" },
      { key: "ethics", label: "Cosa faresti se scoprissi una prova a sfavore del tuo cliente?" },
      { key: "study", label: "Come organizzeresti lo studio e i collaboratori?" },
    ],
  },
  {
    slug: "staff",
    name: "Staff",
    category: "Staff",
    shortDescription: "Entra nel team che supporta la community e tutela la qualità del roleplay.",
    description:
      "Lo Staff di Riverside RP gestisce assistenza, segnalazioni e supporto alla community. Cerchiamo persone equilibrate, pazienti e competenti, capaci di applicare il regolamento in modo imparziale.",
    requirements:
      "Età minima 18 anni\nNessuna sanzione grave negli ultimi 60 giorni\nDisponibilità minima 12 ore settimanali\nBuona conoscenza del regolamento\nMicrofono e Discord attivi",
    slots: 3,
    sortOrder: 19,
    extraInfo: "Sono previsti un colloquio e un periodo di prova di 2 settimane.",
    questions: [
      { key: "admin_exp", label: "Hai esperienze amministrative, OOC o in altri server?" },
      { key: "report", label: "Come gestiresti una segnalazione?" },
      { key: "conflict", label: "Come risolveresti un conflitto tra due giocatori?" },
      { key: "hours", label: "Quante ore puoi dedicare al server ogni settimana?" },
      { key: "why", label: "Perché dovremmo scegliere te?" },
    ],
  },
  {
    slug: "streamer",
    name: "Streamer",
    category: "Community",
    shortDescription: "Crea contenuti su Riverside RP e fai crescere la community.",
    description:
      "Il programma Streamer supporta creator che vogliono raccontare Riverside RP. Valutiamo la qualità dei contenuti, la costanza e il rispetto delle regole di riservatezza. È richiesto un comportamento esemplare in live.",
    requirements:
      "Canale attivo su Twitch, YouTube o TikTok\nContenuti coerenti con il regolamento\nNessuna sanzione grave attiva\nImpegno minimo di 2 dirette settimanali",
    slots: 5,
    sortOrder: 20,
    extraInfo: "Gli streamer approvati ricevono un ruolo dedicato e possono accedere a eventi riservati.",
    questions: [
      { key: "twitch", label: "Link al canale Twitch", fieldType: "URL", required: false },
      { key: "youtube", label: "Link al canale YouTube", fieldType: "URL", required: false },
      { key: "tiktok", label: "Link al canale TikTok", fieldType: "URL", required: false },
      {
        key: "viewers",
        label: "Numero medio di spettatori",
        fieldType: "NUMBER",
        required: true,
        placeholder: "Es. 150",
      },
      { key: "streaming_exp", label: "Descrivi la tua esperienza nello streaming." },
      { key: "schedule", label: "Con quale frequenza e in quali orari trasmetti?" },
      { key: "project", label: "Qual è il tuo progetto di contenuti per Riverside RP?" },
    ],
  },
];

const NEWS = [
  {
    slug: "apertura-whitelist",
    title: "Whitelist ufficialmente aperte",
    excerpt:
      "Sono aperte le candidature whitelist per Riverside RP. Completa il background, rispondi al questionario e preparati a scrivere la tua storia.",
    content:
      "La città di Riverside apre ufficialmente le porte ai nuovi cittadini.\n\nPer entrare devi:\n\n1. Accedere al portale con Discord\n2. Completare la verifica automatica nel server Discord\n3. Compilare il background del tuo personaggio\n4. Inviare la richiesta di whitelist\n\nLo staff esamina ogni candidatura con attenzione. Prenditi il tempo necessario per scrivere una storia coerente: è il primo passo per vivere un'esperienza di roleplay di qualità.\n\nCi vediamo in città.",
    daysAgo: 2,
  },
  {
    slug: "nuovi-bandi-attivita",
    title: "Nuovi bandi per le attività della città",
    excerpt:
      "Concessionario, LSPD, EMS, locali e molto altro: scopri tutti i bandi aperti e candida la tua attività.",
    content:
      "Sono disponibili 20 bandi dedicati alle attività e alle fazioni di Riverside RP.\n\nOgni bando ha requisiti e domande specifiche. Puoi candidarti direttamente dal portale: la candidatura viene numerata, tracciata e valutata dallo staff competente.\n\nLe gestioni approvate ricevono il ruolo Discord dedicato e l'accesso agli strumenti di gestione della propria attività.\n\nConsulta la sezione Bandi per tutti i dettagli.",
    daysAgo: 5,
  },
  {
    slug: "regolamento-v1",
    title: "Regolamento ufficiale v1.0",
    excerpt:
      "È online il regolamento ufficiale Riverside RP. Leggilo e accettalo prima di inviare la whitelist.",
    content:
      "Il regolamento cittadino è stato pubblicato nella sua versione 1.0.\n\nIl documento raccoglie i principi generali, le regole di roleplay, le norme sulle attività criminali, la condotta, le regole per gli streamer e il sistema sanzionatorio.\n\nL'accettazione del regolamento è obbligatoria per inviare la richiesta di whitelist e viene registrata con data, versione e utente.\n\nBuon roleplay.",
    daysAgo: 8,
  },
];

async function seedNews() {
  for (const post of NEWS) {
    const publishedAt = new Date();
    publishedAt.setDate(publishedAt.getDate() - post.daysAgo);
    await prisma.newsPost.upsert({
      where: { slug: post.slug },
      update: { title: post.title, excerpt: post.excerpt, content: post.content },
      create: {
        slug: post.slug,
        title: post.title,
        excerpt: post.excerpt,
        content: post.content,
        isPublished: true,
        publishedAt,
      },
    });
  }
  console.log(`✓ ${NEWS.length} notizie pubblicate`);
}

/* ------------------------------------------------------------------ */
/* REGOLAMENTO                                                         */
/* ------------------------------------------------------------------ */

const REGULATION = {
  version: "1.0",
  title: "Regolamento Ufficiale Riverside RP",
  sections: [
    {
      title: "1. Principi generali",
      content:
        "Riverside RP è una community che ha come obiettivo la creazione di storie condivise. Ogni giocatore è tenuto a rispettare gli altri, a mantenere un comportamento maturo e a collaborare alla qualità del roleplay.\n\nIl mancato rispetto delle persone, le discriminazioni, le molestie e qualsiasi forma di abuso sono vietati e comportano l'immediata sospensione dall'accesso.\n\nL'interpretazione deve sempre essere separata dalla persona: IC è il personaggio, OOC è il giocatore. Litigi, rancori e informazioni personali non devono mai entrare nel gioco.",
    },
    {
      title: "2. Regole di roleplay",
      content:
        "È obbligatorio interpretare il proprio personaggio in modo coerente con la sua storia, le sue capacità e la sua condizione fisica. Le azioni devono avere conseguenze realistiche e durature.\n\nSono vietati il Powergaming, il Metagaming, il Fail RP, il RDM, il VDM e il Combat Logging. Il Fear RP deve essere rispettato in ogni situazione di pericolo concreto.\n\nL'utilizzo di /me e /do deve arricchire la scena. Le azioni non devono essere imposte agli altri giocatori senza possibilità di replica.",
    },
    {
      title: "3. Zona sicura e attività criminali",
      content:
        "Le zone sicure sono indicate in città e non possono essere teatro di attività criminali. Le rapine devono rispettare limiti di valore, numero di partecipanti e regole di ingaggio stabilite dallo staff.\n\nÈ vietato rapinare giocatori appena arrivati, in fase di avvio della propria storia, oppure durante eventi ufficiali. Ogni rapina deve avere una motivazione roleplay credibile.\n\nLe forze dell'ordine devono rispettare le procedure interne e non possono abusare dei propri poteri.",
    },
    {
      title: "4. Comunicazione e condotta",
      content:
        "L'uso della voce è parte integrante del roleplay. È vietato urlare, usare un tono irrispettoso o coprire le comunicazioni altrui in modo da impedire la scena.\n\nLe comunicazioni OOC devono avvenire tramite i canali dedicati. Non è consentito divulgare informazioni riservate della città, delle fazioni o degli eventi.\n\nLa pubblicità non autorizzata, lo spam e la condivisione di contenuti illegali sono vietati.",
    },
    {
      title: "5. Streamer e contenuti",
      content:
        "Gli streamer devono rispettare il regolamento anche durante le dirette. È vietato stream-sniping e la diffusione di informazioni che possano avvantaggiare altri giocatori.\n\nLe scene sensibili devono essere gestite con prudenza. Lo staff può richiedere la rimozione di contenuti che danneggiano la community.\n\nLa partecipazione al programma Streamer non esonera dal rispetto delle regole.",
    },
    {
      title: "6. Sanzioni e ricorsi",
      content:
        "Le violazioni del regolamento comportano sanzioni progressive: richiamo, sospensione temporanea, sospensione permanente. La gravità e la recidività sono valutate dallo staff.\n\nOgni sanzione può essere contestata tramite i canali ufficiali entro 7 giorni. I ricorsi sono esaminati da un membro del management non coinvolto nel caso.\n\nLe decisioni dello staff devono essere rispettate. L'insulto o la minaccia verso lo staff costituisce aggravante.",
    },
  ],
};

/* ------------------------------------------------------------------ */
/* SEED                                                                */
/* ------------------------------------------------------------------ */

async function seedPermissionsAndRoles() {
  for (const p of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key: p.key }, update: { label: p.label, group: p.group }, create: p });
  }

  const permissions = await prisma.permission.findMany();
  const byKey = new Map(permissions.map((p) => [p.key, p]));

  for (const role of ROLES) {
    const saved = await prisma.role.upsert({
      where: { key: role.key },
      update: { name: role.name, description: role.description, isSystem: role.isSystem ?? false },
      create: { key: role.key, name: role.name, description: role.description, isSystem: role.isSystem ?? false },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: saved.id } });
    await prisma.rolePermission.createMany({
      data: role.permissions
        .map((key) => byKey.get(key))
        .filter(Boolean)
        .map((p) => ({ roleId: saved.id, permissionId: p!.id })),
    });
  }
  console.log(`✓ ${PERMISSIONS.length} permessi e ${ROLES.length} ruoli`);
}

async function seedRegulation() {
  const regulation = await prisma.regulation.upsert({
    where: { version: REGULATION.version },
    update: { title: REGULATION.title, isPublished: true, publishedAt: new Date() },
    create: {
      version: REGULATION.version,
      title: REGULATION.title,
      isPublished: true,
      publishedAt: new Date(),
    },
  });

  const existing = await prisma.regulationSection.count({ where: { regulationId: regulation.id } });
  if (existing === 0) {
    await prisma.regulationSection.createMany({
      data: REGULATION.sections.map((s, i) => ({ ...s, order: i, regulationId: regulation.id })),
    });
  }
  console.log("✓ Regolamento v" + REGULATION.version);
}

async function seedWhitelistQuestions() {
  for (const [index, q] of WHITELIST_QUESTIONS.entries()) {
    await prisma.whitelistQuestion.upsert({
      where: { key: q.key },
      update: { question: q.question, helpText: q.helpText, order: index, isActive: true },
      create: { ...q, order: index },
    });
  }
  console.log(`✓ ${WHITELIST_QUESTIONS.length} domande whitelist`);
}

async function seedTenders() {
  for (const tender of TENDERS) {
    const saved = await prisma.tender.upsert({
      where: { slug: tender.slug },
      update: {
        name: tender.name,
        category: tender.category,
        shortDescription: tender.shortDescription,
        description: tender.description,
        requirements: tender.requirements,
        slots: tender.slots,
        sortOrder: tender.sortOrder,
        extraInfo: tender.extraInfo ?? null,
      },
      create: {
        slug: tender.slug,
        name: tender.name,
        category: tender.category,
        shortDescription: tender.shortDescription,
        description: tender.description,
        requirements: tender.requirements,
        slots: tender.slots,
        sortOrder: tender.sortOrder,
        extraInfo: tender.extraInfo ?? null,
        status: "OPEN",
        isActive: true,
        opensAt: new Date(),
        closesAt: null,
      },
    });

    const count = await prisma.tenderQuestion.count({ where: { tenderId: saved.id } });
    if (count === 0) {
      await prisma.tenderQuestion.createMany({
        data: tender.questions.map((q, index) => ({
          tenderId: saved.id,
          key: q.key,
          label: q.label,
          fieldType: q.fieldType ?? "TEXTAREA",
          options: JSON.stringify(q.options ?? []),
          placeholder: q.placeholder ?? null,
          required: q.required ?? true,
          order: index,
        })),
      });
    }
  }
  console.log(`✓ ${TENDERS.length} bandi con questionari dedicati`);
}

async function seedAppointmentAvailability() {
  const existing = await prisma.appointmentAvailability.count();
  if (existing > 0) {
    console.log("✓ Disponibilità appuntamenti già presenti");
    return;
  }

  const data: { service: string; weekday: number; startMinute: number; endMinute: number; slotMinutes: number }[] = [];
  // EMS: lunedì - venerdì 15:00 → 21:00
  for (let d = 1; d <= 5; d++) {
    data.push({ service: "EMS", weekday: d, startMinute: 15 * 60, endMinute: 21 * 60, slotMinutes: 30 });
  }
  // LSPD: martedì - sabato 16:00 → 22:00
  for (let d = 2; d <= 6; d++) {
    data.push({ service: "LSPD", weekday: d, startMinute: 16 * 60, endMinute: 22 * 60, slotMinutes: 30 });
  }
  await prisma.appointmentAvailability.createMany({ data });
  console.log(`✓ ${data.length} fasce di disponibilità appuntamenti`);
}

async function main() {
  console.log("Seed Riverside RP in corso...");
  await seedPermissionsAndRoles();
  await seedRegulation();
  await seedNews();
  await seedWhitelistQuestions();
  await seedTenders();
  await seedAppointmentAvailability();
  console.log("Seed completato.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
