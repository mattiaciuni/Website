import { Prisma, PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();

const MODULES = [
  "tickets",
  "welcome",
  "support",
  "partnership",
  "factions",
  "activities",
  "validation",
  "ssteam",
  "donations",
  "streamers",
  "roles",
  "nicknames",
  "logging",
  "moderation",
  "automations",
  "access_control",
  "configuration",
];

// ID reali del server Riverside RP (categorie Discord dei ticket).
const DISCORD_CATEGORIES = {
  supporto: "1579487313103290419",
  donazioni: "1579487313103290422",
  partner: "1579487313103290424",
  streamer: "1579487313103290425",
  attivita: "1579487313103290426",
  fazione: "1579487313267007498",
  convalida: "1579487313267007500",
  ssteam: "1579487313267007501",
};

const WELCOME_CHANNEL_ID = "1579487314088829007";
const MEMBER_COUNTER_CHANNEL_ID = "1579487314088829004";

const CATEGORIES: Prisma.TicketCategoryCreateInput[] = [
  {
    key: "generale",
    label: "Ticket Generale",
    description: "Assistenza generale, problemi account e segnalazioni.",
    moduleKey: "support",
    position: 1,
    parentChannelId: DISCORD_CATEGORIES.supporto,
    suggestedRoleNames: ["Helper", "Moderatore", "Admin", "Head Admin", "Management", "Owner"],
    reasons: [
      { label: "Assistenza generale", value: "assistenza_generale" },
      { label: "Problema account", value: "problema_account" },
      { label: "Segnalazione bug", value: "segnalazione_bug" },
      { label: "Altro", value: "altro" },
    ],
    formFields: [
      { key: "descrizione", label: "Descrivi la tua richiesta", style: "long", required: true, placeholder: "Spiega il problema con il maggior dettaglio possibile" },
    ],
  },
  {
    key: "partner",
    label: "Ticket Partner",
    description: "Richieste di collaborazione e partnership (aperto anche senza whitelist).",
    moduleKey: "partnership",
    position: 2,
    parentChannelId: DISCORD_CATEGORIES.partner,
    suggestedRoleNames: ["Responsabile Partnership", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Proposta partnership", value: "proposta" },
      { label: "Informazioni", value: "informazioni" },
    ],
    formFields: [
      { key: "nome_community", label: "Nome community", style: "short", required: true },
      { key: "discord_id_referente", label: "Discord ID referente", style: "short", required: true },
      { key: "numero_membri", label: "Numero membri", style: "short", required: true },
      { key: "tipologia", label: "Tipologia community", style: "short", required: true, placeholder: "Roleplay, Gaming, Community..." },
      { key: "proposta", label: "Descrizione e proposta", style: "long", required: true, placeholder: "Descrivi la collaborazione e i link social" },
    ],
  },
  {
    key: "fazioni",
    label: "Ticket Fazione",
    description: "Richieste e comunicazioni riguardanti le fazioni.",
    moduleKey: "factions",
    position: 3,
    parentChannelId: DISCORD_CATEGORIES.fazione,
    suggestedRoleNames: ["Responsabile Criminalità", "Responsabile Legalità", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Richiesta informazioni", value: "informazioni" },
      { label: "Problemi interni", value: "problemi_interni" },
      { label: "Richiesta gestione fazione", value: "gestione" },
      { label: "Segnalazione", value: "segnalazione" },
      { label: "Richiesta operativa", value: "operativa" },
    ],
    formFields: [
      { key: "nome_fazione", label: "Nome fazione", style: "short", required: true },
      { key: "ruolo", label: "Ruolo ricoperto", style: "short", required: true },
      { key: "descrizione", label: "Descrizione", style: "long", required: true },
    ],
  },
  {
    key: "attivita",
    label: "Ticket Attività",
    description: "Concessionari, aziende e attività commerciali.",
    moduleKey: "activities",
    position: 4,
    parentChannelId: DISCORD_CATEGORIES.attivita,
    suggestedRoleNames: ["Responsabili Attività", "Responsabile Legalità", "Responsabile Criminalità", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Richiesta informazioni", value: "informazioni" },
      { label: "Problemi gestionali", value: "problemi_gestionali" },
      { label: "Richiesta amministrativa", value: "amministrativa" },
      { label: "Modifica aziendale", value: "modifica" },
      { label: "Segnalazione dipendente", value: "segnalazione_dipendente" },
      { label: "Richiesta autorizzazione", value: "autorizzazione" },
    ],
    formFields: [
      { key: "nome_attivita", label: "Nome attività", style: "short", required: true },
      { key: "referente", label: "Referente", style: "short", required: true },
      { key: "descrizione", label: "Descrizione della richiesta", style: "long", required: true },
    ],
  },
  {
    key: "convalida",
    label: "Ticket Convalida",
    description: "Convalida identità, Steam Hex, personaggio e requisiti whitelist.",
    moduleKey: "validation",
    position: 5,
    parentChannelId: DISCORD_CATEGORIES.convalida,
    suggestedRoleNames: ["Addetto Whitelist", "Staff autorizzato", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Convalida identità", value: "identita" },
      { label: "Convalida Steam Hex", value: "steam_hex" },
      { label: "Convalida personaggio", value: "personaggio" },
      { label: "Documentazione", value: "documentazione" },
      { label: "Requisiti whitelist", value: "whitelist" },
    ],
    formFields: [
      { key: "nome_cognome_ic", label: "Nome e cognome IC", style: "short", required: true },
      { key: "steam_hex", label: "Steam Hex", style: "short", required: true },
      { key: "steam_id", label: "Steam ID", style: "short", required: true },
      { key: "documentazione", label: "Documentazione", style: "long", required: true, placeholder: "Link a screenshot o documenti" },
    ],
  },
  {
    key: "ssteam",
    label: "Ticket SS Team",
    description: "Canale riservato al team autorizzato: segnalazioni interne, verifiche, supervisione.",
    moduleKey: "ssteam",
    position: 6,
    parentChannelId: DISCORD_CATEGORIES.ssteam,
    suggestedRoleNames: ["SS Team", "Responsabile Staff", "Staff Manager", "Founder", "Owner"],
    reasons: [
      { label: "Segnalazione interna", value: "segnalazione_interna" },
      { label: "Richiesta supervisione", value: "supervisione" },
      { label: "Comunicazione riservata", value: "comunicazione" },
      { label: "Verifica", value: "verifica" },
    ],
    formFields: [
      { key: "oggetto", label: "Oggetto", style: "short", required: true },
      { key: "segnalazione", label: "Dettaglio riservato", style: "long", required: true },
    ],
  },
  {
    key: "donazioni",
    label: "Ticket Donazioni",
    description: "Informazioni pacchetti, verifica transazioni e supporto donazioni. Non inserire dati di carte o informazioni finanziarie sensibili.",
    moduleKey: "donations",
    position: 7,
    parentChannelId: DISCORD_CATEGORIES.donazioni,
    suggestedRoleNames: ["Responsabile Donazioni", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Informazioni pacchetti", value: "pacchetti" },
      { label: "Assistenza", value: "assistenza" },
      { label: "Segnalazione pagamento", value: "pagamento" },
      { label: "Verifica transazione", value: "transazione" },
    ],
    formFields: [
      { key: "pacchetto", label: "Pacchetto", style: "short", required: true },
      { key: "id_transazione", label: "ID transazione (non dati carta)", style: "short", required: true },
      { key: "descrizione", label: "Descrizione", style: "long", required: false },
    ],
  },
  {
    key: "streamer",
    label: "Ticket Streamer",
    description: "Verifica streamer, problemi di diretta e comunicazioni con il responsabile streamer.",
    moduleKey: "streamers",
    position: 8,
    parentChannelId: DISCORD_CATEGORIES.streamer,
    suggestedRoleNames: ["Responsabile Streamer", "Management", "Founder", "Owner"],
    reasons: [
      { label: "Verifica account streamer", value: "verifica" },
      { label: "Problema diretta", value: "problema_diretta" },
      { label: "Informazioni", value: "informazioni" },
    ],
    formFields: [
      { key: "canale_twitch", label: "Canale Twitch", style: "short", required: false },
      { key: "descrizione", label: "Descrizione", style: "long", required: true },
    ],
  },
];

const ACCESS_QUESTIONS = [
  { key: "ic_name", label: "Nome e cognome IC", style: "short", required: true, maxLength: 120, placeholder: "Mario Rossi" },
  { key: "discord_name", label: "Nome Discord", style: "short", required: true, maxLength: 100 },
  { key: "steam_hex", label: "Steam Hex", style: "short", required: true, maxLength: 40, placeholder: "steam:110000112345678" },
  { key: "steam_id", label: "Steam ID", style: "short", required: true, maxLength: 40, placeholder: "76561198000000000" },
  { key: "whitelist", label: "Stato whitelist", style: "short", required: true, maxLength: 60, placeholder: "Approvata / In attesa / Non whitelistato" },
  { key: "assistance_type", label: "Tipologia di assistenza richiesta", style: "short", required: true, maxLength: 120 },
  { key: "description", label: "Breve descrizione della necessità", style: "long", required: true, maxLength: 1500 },
];

// Gerarchia ufficiale Riverside RP: gli incarichi sono nomi, non ID Discord.
const HIERARCHY: { section: string; level: number; names: string[] }[] = [
  {
    section: "DIREZIONE",
    level: 100,
    names: ["Owner", "[ᴏᴡɴᴇʀ] SQUALO", "[ᴏᴡɴᴇʀ] BaccTB", "Founder", "Co-Founder"],
  },
  {
    section: "MANAGEMENT E SVILUPPO",
    level: 90,
    names: [
      "Staff Manager",
      "[ꜱᴛᴀꜰꜰ ᴍᴀɴᴀɢᴇʀ] Cecilia🧪",
      "Responsabile Staff",
      "Developer",
      "[ᴅᴇᴠᴇʟᴏᴘᴇʀ] LEO",
      "Supp. Dev",
      "Mapper",
    ],
  },
  {
    section: "STAFF AMMINISTRATIVO",
    level: 80,
    names: [
      "Head Admin",
      "Admin",
      "Admin in Prova",
      "Moderatore",
      "Moderatore in Prova",
      "Helper",
      "[ʜᴇʟᴘᴇʀ] Drip",
      "[ʜᴇʟᴘᴇʀ] Wolf_Official_tv",
      "Staff in Prova",
      "[ꜱᴛᴀꜰꜰ ɪɴ ᴘʀᴏᴠᴀ] Fabio",
      "[ꜱᴛᴀꜰꜰ ɪɴ ᴘʀᴏᴠᴀ] Gabri",
      "[ꜱᴛᴀꜰꜰ ɪɴ ᴘʀᴏᴠᴀ] NaGini",
      "[ꜱᴛᴀꜰꜰ ɪɴ ᴘʀᴏᴠᴀ] tia",
    ],
  },
  {
    section: "TEAM SPECIALIZZATI",
    level: 70,
    names: [
      "Gestore team anticheat",
      "[ɢᴇꜱᴛᴏʀᴇ ᴛᴇᴀᴍ ᴀᴄ] rzn",
      "SS team",
      "Game Master",
      "[ꜱᴛᴀꜰꜰ ᴍᴀɴᴀɢᴇʀ] Cecilia🧪",
      "Supporto Staff",
      "[ɢᴇꜱᴛᴏʀᴇ ᴛᴇᴀᴍ ᴀᴄ] rzn",
    ],
  },
  {
    section: "RESPONSABILI SETTORI",
    level: 60,
    names: [
      "💀｜Responsabile Criminalità",
      "🏢｜Responsabile Legalità",
      "💰｜Responsabile Donazioni",
      "💼｜Responsabile Parthnership",
      "🎬｜Responsabile Streamer",
      "🎊｜Responsabile Eventi",
      "🎊｜Team Eventi",
      "📲｜Responsabile Social",
      "📋 | Addetto Whitelist",
    ],
  },
  {
    section: "RUOLO GENERALE",
    level: 50,
    names: ["Staff di Riverside"],
  },
];

function assigneeOf(name: string): string | null {
  const match = name.match(/^\[[^\]]+\]\s*(.+)$/);
  return match ? match[1].trim() : null;
}

async function main(): Promise<void> {
  const email = (process.env.SEED_ADMIN_EMAIL || "founder@riverside.local").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "CambiaQuestaPassword1!";

  const founder = await db.panelUser.upsert({
    where: { email },
    create: { email, passwordHash: hashPassword(password), displayName: "Founder", role: "FOUNDER" },
    update: {},
  });

  for (const key of MODULES) {
    await db.moduleConfig.upsert({ where: { key }, create: { key, enabled: true }, update: {} });
  }

  for (const category of CATEGORIES) {
    const { key, ...data } = category;
    const existing = await db.ticketCategory.findUnique({ where: { key: key! } });
    if (!existing) {
      await db.ticketCategory.create({ data: { key: key!, ...data } });
      continue;
    }
    // Applica gli ID ufficiali solo dove la configurazione è ancora vuota.
    const patch: Prisma.TicketCategoryUpdateInput = {};
    if (!existing.parentChannelId && data.parentChannelId) patch.parentChannelId = data.parentChannelId as string;
    if (existing.suggestedRoleNames.length === 0 && data.suggestedRoleNames) {
      patch.suggestedRoleNames = data.suggestedRoleNames;
    }
    if (Object.keys(patch).length > 0) {
      await db.ticketCategory.update({ where: { key: key! }, data: patch });
    }
  }

  const welcome = await db.welcomeConfig.findUnique({ where: { id: "main" } });
  if (!welcome) {
    await db.welcomeConfig.create({
      data: { id: "main", channelId: WELCOME_CHANNEL_ID, portalUrl: process.env.APP_URL || "http://localhost:3000", initialRoleIds: [] },
    });
  } else if (!welcome.channelId) {
    await db.welcomeConfig.update({ where: { id: "main" }, data: { channelId: WELCOME_CHANNEL_ID } });
  }

  const stream = await db.streamConfig.findUnique({ where: { id: "main" } });
  if (!stream) await db.streamConfig.create({ data: { id: "main", pollInterval: 120 } });

  const access = await db.accessFormConfig.findUnique({ where: { id: "main" } });
  if (!access) {
    await db.accessFormConfig.create({
      data: {
        id: "main",
        questions: ACCESS_QUESTIONS as unknown as Prisma.InputJsonValue,
        visibleChannelIds: [],
      },
    });
  }

  if ((await db.accessRevocationRule.count()) === 0) {
    await db.accessRevocationRule.create({
      data: { name: "Esempio: requisito ruolo verificato", type: "ROLE_MISSING", enabled: false },
    });
  }

  const counter = await db.memberCounterConfig.findUnique({ where: { id: "main" } });
  if (!counter) {
    await db.memberCounterConfig.create({
      data: { id: "main", channelId: MEMBER_COUNTER_CHANNEL_ID, intervalSeconds: 600 },
    });
  }

  const card = await db.welcomeCardConfig.findUnique({ where: { id: "main" } });
  if (!card) await db.welcomeCardConfig.create({ data: { id: "main" } });

  if ((await db.hierarchyEntry.count()) === 0) {
    let position = 0;
    for (const section of HIERARCHY) {
      for (const name of section.names) {
        position += 1;
        await db.hierarchyEntry.create({
          data: {
            name,
            section: section.section,
            assigneeName: assigneeOf(name),
            level: section.level,
            priority: section.level * 100 - position,
            position,
          },
        });
      }
    }
  }

  const guildId = process.env.DISCORD_GUILD_ID;
  if (guildId) {
    await db.discordGuild.upsert({ where: { discordId: guildId }, create: { discordId: guildId }, update: {} });
  }

  console.log(`Seed completato. Account founder: ${founder.email}`);
  console.log(`Categorie ticket con ID ufficiali: ${Object.keys(DISCORD_CATEGORIES).length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
