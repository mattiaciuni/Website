import { db } from "../src/lib/db";

type Question = { key: string; label: string; style: "short" | "long"; required: boolean; section: string };

const OOC = "INFORMAZIONI OOC";
const IC = "INFORMAZIONI IC";

function q(key: string, label: string, style: "short" | "long", section: string, required = true): Question {
  return { key, label, style, section, required };
}

function ooc(experienceLabel: string): Question[] {
  return [
    q("nome", "Nome", "short", OOC),
    q("eta", "Età", "short", OOC),
    q("tempo_rp", "Da quanto tempo fai RP?", "short", OOC),
    q("esperienza", experienceLabel, "long", OOC),
    q("disponibilita", "Quanto tempo puoi dedicare al server?", "short", OOC),
  ];
}

function ic(motivation: string, experience: string, scenario: string): Question[] {
  return [
    q("nome_cognome", "Nome e cognome", "short", IC),
    q("eta_ic", "Età", "short", IC),
    q("telefono", "Numero di telefono", "short", IC),
    q("motivazione", motivation, "long", IC),
    q("esperienza_ic", experience, "long", IC),
    q("scenario", scenario, "long", IC),
  ];
}

function publicRoleOoc(experienceLabel: string): Question[] {
  return [
    q("nome", "Nome", "short", OOC),
    q("eta", "Età", "short", OOC),
    q("tempo_rp", "Da quanto tempo fai RP?", "short", OOC),
    q("esperienza", experienceLabel, "long", OOC),
    q("basi_rp", "Conosci le basi del roleplay del ruolo?", "short", OOC),
    q("disponibilita", "Quanto tempo puoi dedicare al server?", "short", OOC),
  ];
}

type BandoSeed = {
  key: string;
  label: string;
  emoji: string;
  title: string;
  description: string;
  roleId: string;
  questions: Question[];
};

const BANDI: BandoSeed[] = [
  {
    key: "concessionario",
    label: "Concessionario",
    emoji: "🚗",
    title: "BANDI CONCESSIONARIO APERTI",
    description: "Vendita di veicoli e consulenza ai clienti nella scelta dell’auto.",
    roleId: "1579487311987609602",
    questions: [
      ...ooc("Hai già lavorato in un concessionario in RP?"),
      ...ic(
        "Perché vuoi lavorare al Concessionario?",
        "Hai esperienza nella vendita di veicoli?",
        "Come ti comporteresti con un cliente indeciso?",
      ),
    ],
  },
  {
    key: "armeria200",
    label: "Armeria 200",
    emoji: "🔫",
    title: "BANDI ARMERIA 200 APERTI",
    description: "Armeria di Riverside: vendita al banco e assistenza alla clientela.",
    roleId: "1579487311987609603",
    questions: [
      ...ooc("Hai già lavorato in un’armeria in RP?"),
      ...ic(
        "Perché vuoi lavorare all’Armeria 200?",
        "Hai già esperienza in questo settore?",
        "Come gestiresti un cliente che non rispetta le regole?",
      ),
    ],
  },
  {
    key: "lsc",
    label: "LSC",
    emoji: "🧰",
    title: "BANDI LSC APERTI",
    description: "Officina meccanica per manutenzione, riparazioni e modifiche ai veicoli.",
    roleId: "1579487311987609601",
    questions: [
      ...ooc("Hai già lavorato come meccanico in RP?"),
      ...ic(
        "Perché vuoi lavorare alla LSC?",
        "Hai esperienza con riparazioni o modifiche ai veicoli?",
        "Come gestiresti un cliente insoddisfatto?",
      ),
    ],
  },
  {
    key: "ushero",
    label: "Ushero",
    emoji: "👠",
    title: "BANDI USHERO APERTI",
    description: "Locale serale con accoglienza degli ospiti e servizio alla clientela.",
    roleId: "1579487311975157839",
    questions: [
      ...ooc("Hai già lavorato in un locale simile in RP?"),
      ...ic(
        "Perché vuoi lavorare all’Ushero?",
        "Hai già esperienza nel settore?",
        "Come ti comporteresti con un cliente maleducato?",
      ),
    ],
  },
  {
    key: "bennys",
    label: "Bennys",
    emoji: "🧰",
    title: "BANDI BENNYS APERTI",
    description: "Officina per riparazioni e personalizzazione di auto e altri veicoli.",
    roleId: "1579487311987609600",
    questions: [
      ...ooc("Hai già lavorato da Bennys o in un’officina in RP?"),
      ...ic(
        "Perché vuoi lavorare da Bennys?",
        "Hai esperienza con riparazioni o modifiche?",
        "Come gestiresti più clienti in attesa?",
      ),
    ],
  },
  {
    key: "bellevue",
    label: "Bellevue",
    emoji: "🍸",
    title: "BANDI BELLEVUE APERTI",
    description: "Locale elegante, con servizio agli ospiti e cura dell’accoglienza.",
    roleId: "1579487311975157838",
    questions: [
      ...ooc("Hai già lavorato in un locale simile in RP?"),
      ...ic(
        "Perché vuoi lavorare al Bellevue?",
        "Hai già esperienza a contatto con il pubblico?",
        "Come accoglieresti un nuovo cliente?",
      ),
    ],
  },
  {
    key: "alamo",
    label: "Alamo Bar",
    emoji: "🏝️",
    title: "BANDI ALAMO BAR APERTI",
    description: "Bar di ritrovo con servizio al bancone e accoglienza dei clienti.",
    roleId: "1579487311975157837",
    questions: [
      ...ooc("Hai già lavorato in un bar o locale in RP?"),
      ...ic(
        "Perché vuoi lavorare all’Alamo Bar?",
        "Hai esperienza nel servizio ai clienti?",
        "Come gestiresti un cliente che crea problemi?",
      ),
    ],
  },
  {
    key: "aldente",
    label: "Al Dente",
    emoji: "🍕",
    title: "BANDI AL DENTE APERTI",
    description: "Ristorante con preparazione dei piatti, gestione degli ordini e servizio ai tavoli.",
    roleId: "1579487311975157836",
    questions: [
      ...ooc("Hai già lavorato in un ristorante in RP?"),
      ...ic(
        "Perché vuoi lavorare da Al Dente?",
        "Preferisci lavorare in cucina o servire i clienti?",
        "Come reagiresti a un reclamo su un ordine?",
      ),
    ],
  },
  {
    key: "tabaccaio",
    label: "Tabaccaio",
    emoji: "🚬",
    title: "BANDI TABACCAIO APERTI",
    description: "Tabaccheria con vendita al banco e servizio alla clientela.",
    roleId: "1579487311975157833",
    questions: [
      ...ooc("Hai già lavorato in un negozio simile in RP?"),
      ...ic(
        "Perché vuoi lavorare al Tabaccaio?",
        "Hai esperienza nella vendita?",
        "Come gestiresti un cliente maleducato?",
      ),
    ],
  },
  {
    key: "agenziaimmobiliare",
    label: "Agenzia Immobiliare",
    emoji: "🏢",
    title: "BANDI AGENZIA IMMOBILIARE APERTI",
    description: "Intermediazione immobiliare e assistenza ai clienti nella ricerca di una casa.",
    roleId: "1579487311975157832",
    questions: [
      ...ooc("Hai già lavorato in un’agenzia immobiliare in RP?"),
      ...ic(
        "Perché vuoi lavorare nell’Agenzia Immobiliare?",
        "Hai esperienza nella vendita o nelle trattative?",
        "Come aiuteresti un cliente a trovare la casa adatta?",
      ),
    ],
  },
  {
    key: "antineas",
    label: "Antineas",
    emoji: "🏛️",
    title: "BANDI ANTINEAS APERTI",
    description: "Attività Antineas: gestione operativa e collaborazione con il team.",
    roleId: "1579487311975157835",
    questions: [
      ...ooc("Hai già lavorato in questa attività o in una simile in RP?"),
      ...ic(
        "Perché vuoi lavorare per Antineas?",
        "Hai già esperienza nel settore?",
        "Quali qualità porteresti al team?",
      ),
    ],
  },
  {
    key: "pawnshop",
    label: "Pawn Shop",
    emoji: "👑",
    title: "BANDI PAWN SHOP APERTI",
    description: "Banco dei pegni: valutazione di oggetti e trattative con la clientela.",
    roleId: "1579487311966773287",
    questions: [
      ...ooc("Hai già lavorato in un Pawn Shop o negozio simile in RP?"),
      ...ic(
        "Perché vuoi lavorare al Pawn Shop?",
        "Hai esperienza nella compravendita?",
        "Come gestiresti una trattativa difficile?",
      ),
    ],
  },
  {
    key: "angels",
    label: "Officina Angels",
    emoji: "🔧",
    title: "BANDI OFFICINA ANGELS APERTI",
    description: "Officina meccanica per diagnosi, riparazioni e assistenza ai clienti.",
    roleId: "1579487311975157840",
    questions: [
      ...ooc("Hai già lavorato come meccanico in RP?"),
      ...ic(
        "Perché vuoi lavorare all’Officina Angels?",
        "Hai esperienza con riparazioni o modifiche?",
        "Come gestiresti un cliente insoddisfatto?",
      ),
    ],
  },
  {
    key: "bahamas",
    label: "Bahamas",
    emoji: "🍹",
    title: "BANDI BAHAMAS APERTI",
    description: "Locale notturno con intrattenimento, serate e accoglienza degli ospiti.",
    roleId: "1579487311975157834",
    questions: [
      ...ooc("Hai già lavorato in un locale simile in RP?"),
      ...ic(
        "Perché vuoi lavorare al Bahamas?",
        "Hai esperienza nel servizio o nell’intrattenimento?",
        "Come gestiresti un cliente che crea problemi?",
      ),
    ],
  },
  {
    key: "weedshop",
    label: "Weed Shop",
    emoji: "🌿",
    title: "BANDI WEEDSHOP APERTI",
    description: "Negozio RP con vendita di prodotti a base di cannabis e servizio al banco.",
    roleId: "1579487311975157831",
    questions: [
      ...ooc("Hai già lavorato in un Weed Shop o negozio simile in RP?"),
      ...ic(
        "Perché vuoi lavorare al Weed Shop?",
        "Hai esperienza nella vendita?",
        "Come ti comporteresti con un cliente indeciso?",
      ),
    ],
  },
  {
    key: "ems",
    label: "EMS",
    emoji: "🚑",
    title: "BANDI EMS APERTI",
    description: "Servizio sanitario RP: soccorso d’emergenza e assistenza ai pazienti.",
    roleId: "1579487311987609604",
    questions: [
      ...publicRoleOoc("Hai già fatto parte dell’EMS in RP?"),
      ...ic(
        "Perché vuoi entrare nell’EMS?",
        "Hai già esperienza in ambito medico?",
        "Quali qualità dovrebbe avere un buon soccorritore?",
      ),
      q("paziente_agitato", "Come ti comporteresti davanti a un paziente agitato?", "long", IC),
      q("emergenza_multipla", "Come gestiresti una situazione con più persone da soccorrere?", "long", IC),
    ],
  },
  {
    key: "lspd",
    label: "LSPD",
    emoji: "🚓",
    title: "BANDI LSPD APERTI",
    description: "Polizia cittadina RP: pattugliamenti, interventi e tutela dell’ordine pubblico.",
    roleId: "1579487311987609605",
    questions: [
      ...publicRoleOoc("Hai già fatto parte delle forze dell’ordine in RP?"),
      ...ic(
        "Perché vuoi entrare nella LSPD?",
        "Hai già esperienza nelle forze dell’ordine?",
        "Quali qualità dovrebbe avere un buon agente?",
      ),
      q("controllo_agitato", "Come ti comporteresti durante un controllo con un cittadino agitato?", "long", IC),
      q("collega_procedure", "Come reagiresti se un collega non rispettasse le procedure?", "long", IC),
    ],
  },
  {
    key: "avvocati",
    label: "Avvocati",
    emoji: "⚖️",
    title: "BANDI AVVOCATI APERTI",
    description: "Consulenza legale e rappresentanza dei cittadini nei procedimenti RP.",
    roleId: "1579487311987609606",
    questions: [
      ...publicRoleOoc("Hai già interpretato il ruolo di avvocato in RP?"),
      ...ic(
        "Perché vuoi diventare avvocato?",
        "Hai già esperienza in ambito legale?",
        "Quali qualità dovrebbe avere un buon avvocato?",
      ),
      q("accusa_ingiusta", "Come ti comporteresti se un cliente fosse accusato ingiustamente?", "long", IC),
    ],
  },
  {
    key: "staff",
    label: "Staff",
    emoji: "📋",
    title: "MODULO CANDIDATURA STAFF",
    description: "Moderazione del server FiveM, assistenza ai giocatori e gestione delle segnalazioni.",
    roleId: "1579487312004259894",
    questions: [
      q("nome_cognome", "Nome e cognome", "short", "CANDIDATURA STAFF"),
      q("eta", "Età", "short", "CANDIDATURA STAFF"),
      q("discord_nick", "Nickname Discord", "short", "CANDIDATURA STAFF"),
      q("tempo_fivem", "Da quanto tempo giochi su FiveM?", "short", "CANDIDATURA STAFF"),
      q("staff_esperienza", "Hai già ricoperto un ruolo nello Staff? Quale e per quanto?", "long", "CANDIDATURA STAFF"),
      q("ore_giorno", "Quante ore al giorno puoi dedicare allo Staff?", "short", "CANDIDATURA STAFF"),
      q("fasce_orarie", "In quali fasce orarie sei maggiormente disponibile?", "short", "CANDIDATURA STAFF"),
      q("motivazione", "Per quale motivo vuoi entrare a far parte del nostro Staff?", "long", "CANDIDATURA STAFF"),
    ],
  },
];

async function main(): Promise<void> {
  const destination = process.env.BANDI_CATEGORY_ID ?? "1579487316882358309";
  let position = 0;
  for (const bando of BANDI) {
    position += 1;
    const data = {
      label: bando.label,
      emoji: bando.emoji,
      title: bando.title,
      description: bando.description,
      questions: bando.questions,
      roleIds: [bando.roleId],
      grantRoleIds: [bando.roleId],
      destinationChannelId: destination,
      enabled: true,
      position,
    };
    const existing = await db.bandoConfig.findUnique({ where: { key: bando.key } });
    if (!existing) {
      await db.bandoConfig.create({ data: { key: bando.key, ...data } });
      console.log(`creato: ${bando.label}`);
      continue;
    }
    await db.bandoConfig.update({
      where: { key: bando.key },
      data: {
        ...data,
        // Mantiene eventuali personalizzazioni già salvate dal pannello.
        label: existing.label,
        emoji: existing.emoji,
        title: existing.title,
        description: existing.description,
        questions: Array.isArray(existing.questions) && (existing.questions as unknown[]).length > 0 ? existing.questions : data.questions,
        roleIds: existing.roleIds.length > 0 ? existing.roleIds : data.roleIds,
        grantRoleIds: existing.grantRoleIds.length > 0 ? existing.grantRoleIds : data.grantRoleIds,
        destinationChannelId: existing.destinationChannelId ?? data.destinationChannelId,
      },
    });
    console.log(`aggiornato: ${bando.label}`);
  }
  console.log(`bandi totali: ${BANDI.length}`);
  await db.$disconnect();
}

void main();
