// RBAC unificato Riverside RP: un solo catalogo di autorizzazioni per sito e Discord.
// I ruoli gestionali (database) estendono i permessi base; le eccezioni individuali
// possono concedere o negare un singolo permesso. La verifica avviene nel backend.

export type PanelRole =
  | "FOUNDER"
  | "MANAGEMENT"
  | "TICKET_MANAGER"
  | "STAFF_MANAGER"
  | "FACTION_MANAGER"
  | "ACTIVITY_MANAGER"
  | "STREAMER_MANAGER"
  | "SUPPORT_MANAGER"
  | "EMS"
  | "LSPD";

export type Permission = string;

export const PERMISSION_GROUPS: { key: string; label: string; permissions: { key: string; label: string }[] }[] = [
  {
    key: "hub",
    label: "Riverside Hub",
    permissions: [
      { key: "hub.configure", label: "Hub · configurare e pubblicare" },
      { key: "hub.tickets.view", label: "Hub · consultare ticket del reparto" },
      { key: "hub.tickets.claim", label: "Hub · prendere in carico ticket del reparto" },
      { key: "hub.tickets.close", label: "Hub · chiudere ticket del reparto" },
      { key: "hub.assistance.view", label: "Hub · consultare richieste assistenza" },
      { key: "hub.convocations.manage", label: "Hub · gestire convocazioni" },
      { key: "hub.players.search", label: "Hub · cercare profili giocatore" },
      { key: "hub.monitoring.view", label: "Hub · consultare registro interno" },
      { key: "hub.feedback.view", label: "Hub · consultare valutazioni" },
    ],
  },
  {
    key: "site",
    label: "Sito",
    permissions: [
      { key: "site.users.view", label: "Utenti · visualizzare" },
      { key: "site.users.edit", label: "Utenti · modificare" },
      { key: "site.whitelist.view", label: "Whitelist · visualizzare" },
      { key: "site.whitelist.approve", label: "Whitelist · approvare" },
      { key: "site.whitelist.reject", label: "Whitelist · negare" },
      { key: "site.whitelist.postpone", label: "Whitelist · rimandare" },
      { key: "site.whitelist.voice", label: "Whitelist · verificare voce bianca" },
      { key: "site.whitelist.settings", label: "Whitelist · modificare requisiti e attese" },
      { key: "site.citizens.view", label: "Cittadini · consultare" },
      { key: "site.citizens.notes", label: "Cittadini · note riservate" },
      { key: "site.citizens.attention", label: "Cittadini · attenzionare" },
      { key: "site.background.view", label: "Background · visualizzare" },
      { key: "site.tenders.manage", label: "Bandi · gestire" },
      { key: "site.applications.manage", label: "Candidature · gestire" },
      { key: "site.factions.manage", label: "Fazioni · gestire" },
      { key: "site.activities.manage", label: "Attività · gestire" },
      { key: "site.appointments.manage", label: "Appuntamenti EMS/LSPD · gestire" },
      { key: "site.notifications.manage", label: "Notifiche · gestire" },
    ],
  },
  {
    key: "discord",
    label: "Discord Management",
    permissions: [
      { key: "discord.dashboard", label: "Dashboard bot" },
      { key: "discord.tickets.view", label: "Ticket · visualizzare" },
      { key: "discord.tickets.claim", label: "Ticket · prendere in carico" },
      { key: "discord.tickets.close", label: "Ticket · chiudere" },
      { key: "discord.tickets.reply", label: "Ticket · rispondere" },
      { key: "discord.tickets.transcript", label: "Ticket · trascrizioni" },
      { key: "discord.welcome", label: "Benvenuto" },
      { key: "discord.streamers", label: "Streamer" },
      { key: "discord.donations", label: "Donazioni" },
      { key: "discord.access", label: "Accesso assistenza" },
      { key: "discord.assistance", label: "Modulo assistenza · gestire" },
      { key: "discord.bandi", label: "Bandi e candidature · gestire" },
      { key: "discord.roles.manage", label: "Ruoli Discord · gestire" },
      { key: "discord.roles.restore", label: "Ripristino ruoli · gestire" },
      { key: "discord.nickname.manage", label: "Automazioni nickname" },
      { key: "discord.logs.view", label: "Log Discord · visualizzare" },
      { key: "discord.bot.configure", label: "Bot · configurare" },
      { key: "discord.modules", label: "Moduli" },
      { key: "discord.staff", label: "Staff del pannello" },
      { key: "discord.configuration", label: "Configurazione Discord" },
    ],
  },
  {
    key: "admin",
    label: "Organizzazione e sistema",
    permissions: [
      { key: "admin.roles.manage", label: "Ruoli gestionali · gestire" },
      { key: "admin.permissions.manage", label: "Permessi · gestire" },
      { key: "admin.settings.manage", label: "Configurazioni · gestire" },
      { key: "admin.automations.manage", label: "Automazioni · gestire" },
      { key: "admin.integrations.manage", label: "Integrazioni e sincronizzazione · gestire" },
      { key: "admin.logs.view", label: "Log unificati · visualizzare" },
    ],
  },
];

// Chiavi storiche ancora usate dalle pagine Discord esistenti: restano valide
// per i ruoli pannello e per i ruoli gestionali già configurati.
const LEGACY_PERMISSIONS = [
  "discord.tickets",
  "discord.roles",
  "discord.logs",
  "discord.dashboard",
  "discord.welcome",
  "discord.streamers",
  "discord.access",
  "discord.assistance",
  "discord.modules",
  "discord.staff",
  "discord.configuration",
];

export const PERMISSIONS: string[] = [
  ...PERMISSION_GROUPS.flatMap((group) => group.permissions.map((permission) => permission.key)),
  ...LEGACY_PERMISSIONS,
];

export const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(
  PERMISSION_GROUPS.flatMap((group) => group.permissions.map((permission) => [permission.key, permission.label])),
);

/** Un permesso nuovo è soddisfatto anche dal vecchio equivalente già assegnato. */
const ALIASES: Record<string, string[]> = {
  "discord.tickets.view": ["discord.tickets"],
  "discord.tickets.close": ["discord.tickets"],
  "discord.tickets.reply": ["discord.tickets"],
  "discord.tickets.claim": ["discord.tickets"],
  "site.whitelist.reject": ["site.whitelist.approve"],
  "site.whitelist.postpone": ["site.whitelist.approve"],
  "site.whitelist.voice": ["site.whitelist.approve"],
  "site.whitelist.settings": ["site.whitelist.approve"],
  "site.citizens.view": ["site.users.view"],
  "site.citizens.notes": ["site.users.edit"],
  "site.citizens.attention": ["site.users.edit"],
  "discord.roles.restore": ["discord.roles.manage"],
  "discord.logs.view": ["discord.logs"],
  "discord.roles.manage": ["discord.roles"],
  "discord.bot.configure": ["discord.modules"],
  "admin.settings.manage": ["discord.configuration"],
  "admin.logs.view": ["discord.logs"],
  "admin.integrations.manage": ["discord.configuration"],
  "discord.assistance": ["discord.configuration", "discord.tickets"],
};

export function hasPermission(permissions: string[], permission: string): boolean {
  if (!permission) return true;
  if (permissions.includes(permission)) return true;
  return (ALIASES[permission] ?? []).some((alias) => permissions.includes(alias));
}

const ALL = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<PanelRole, string[]> = {
  FOUNDER: ALL,
  MANAGEMENT: ALL.filter((permission) => permission !== "admin.permissions.manage"),
  TICKET_MANAGER: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.claim",
    "discord.tickets.close",
    "discord.tickets.reply",
    "discord.logs",
    "discord.logs.view",
    "site.users.view",
  ],
  STAFF_MANAGER: [
    "discord.dashboard",
    "discord.roles",
    "discord.roles.manage",
    "discord.nickname.manage",
    "discord.staff",
    "discord.logs",
    "discord.logs.view",
    "site.users.view",
    "site.applications.manage",
  ],
  FACTION_MANAGER: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.reply",
    "discord.logs",
    "discord.logs.view",
    "site.factions.manage",
  ],
  ACTIVITY_MANAGER: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.reply",
    "discord.logs",
    "discord.logs.view",
    "site.activities.manage",
    "site.applications.manage",
  ],
  STREAMER_MANAGER: [
    "discord.dashboard",
    "discord.streamers",
    "discord.logs",
    "discord.logs.view",
    "site.applications.manage",
  ],
  SUPPORT_MANAGER: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.claim",
    "discord.tickets.reply",
    "discord.access",
    "discord.logs",
    "discord.logs.view",
    "site.whitelist.view",
  ],
  EMS: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.reply",
    "site.appointments.manage",
  ],
  LSPD: [
    "discord.dashboard",
    "discord.tickets",
    "discord.tickets.view",
    "discord.tickets.reply",
    "site.appointments.manage",
  ],
};

export const ROLE_LABELS: Record<PanelRole, string> = {
  FOUNDER: "Founder",
  MANAGEMENT: "Management",
  TICKET_MANAGER: "Responsabile Ticket",
  STAFF_MANAGER: "Responsabile Staff",
  FACTION_MANAGER: "Responsabile Fazioni",
  ACTIVITY_MANAGER: "Responsabile Attività",
  STREAMER_MANAGER: "Responsabile Streamer",
  SUPPORT_MANAGER: "Responsabile Supporto",
  EMS: "EMS",
  LSPD: "LSPD",
};

export type NavItem = { href: string; label: string; permission: string | null; icon?: string };
export type NavGroup = { key: string; label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    items: [
      { href: "/admin", label: "Panoramica", permission: null, icon: "dashboard" },
      { href: "/profilo", label: "La mia whitelist", permission: null, icon: "whitelist" },
      { href: "/admin/integrations", label: "Stato servizi", permission: "admin.integrations.manage", icon: "integration" },
    ],
  },
  {
    key: "community",
    label: "Community",
    items: [
      { href: "/admin/users", label: "Utenti", permission: "site.users.view", icon: "users" },
      { href: "/admin/citizens", label: "Cittadini", permission: "site.citizens.view", icon: "users" },
      { href: "/admin/citizens/attention", label: "Cittadini attenzionati", permission: "site.citizens.notes", icon: "notifications" },
      { href: "/admin/users?verification=PENDING", label: "Verifiche Discord", permission: "site.users.view", icon: "verify" },
      { href: "/admin/whitelist", label: "Whitelist", permission: "site.whitelist.view", icon: "whitelist" },
      { href: "/admin/whitelist/approved", label: "Whitelist approvate", permission: "site.whitelist.view", icon: "whitelist" },
      { href: "/admin/whitelist?tab=background", label: "Background", permission: "site.background.view", icon: "background" },
    ],
  },
  {
    key: "roleplay",
    label: "Roleplay",
    items: [
      { href: "/admin/roleplay?tab=tenders", label: "Bandi", permission: "site.tenders.manage", icon: "tenders" },
      { href: "/admin/roleplay?tab=applications", label: "Candidature", permission: "site.applications.manage", icon: "applications" },
      { href: "/admin/roleplay?tab=factions", label: "Fazioni", permission: "site.factions.manage", icon: "factions" },
      { href: "/admin/roleplay?tab=activities", label: "Attività", permission: "site.activities.manage", icon: "activities" },
      { href: "/admin/roleplay?tab=appointments", label: "Appuntamenti EMS/LSPD", permission: "site.appointments.manage", icon: "appointments" },
    ],
  },
  {
    key: "discord",
    label: "Discord Management",
    items: [
      { href: "/admin/discord", label: "Dashboard bot", permission: "discord.dashboard", icon: "dashboard" },
      { href: "/admin/hub", label: "Riverside Hub", permission: null, icon: "dashboard" },
      { href: "/admin/tickets", label: "Ticket", permission: "discord.tickets.view", icon: "tickets" },
      { href: "/admin/discord/assistance", label: "Modulo assistenza", permission: "discord.assistance", icon: "tickets" },
      { href: "/admin/discord/bandi", label: "Bandi e candidature", permission: "discord.bandi", icon: "applications" },
      { href: "/admin/discord/verification", label: "Verifica", permission: "discord.configuration", icon: "verify" },
      { href: "/admin/discord/welcome", label: "Benvenuto", permission: "discord.welcome", icon: "welcome" },
      { href: "/admin/discord/configuration?tab=contatore", label: "Contatore membri", permission: "discord.configuration", icon: "counter" },
      { href: "/admin/discord/streamers", label: "Streamer", permission: "discord.streamers", icon: "streamers" },
      { href: "/admin/tickets?category=donazioni", label: "Donazioni", permission: "discord.tickets.view", icon: "donations" },
      { href: "/admin/tickets?category=convalida", label: "Convalide", permission: "discord.tickets.view", icon: "verify" },
      { href: "/admin/tickets?category=ss-team", label: "SS Team", permission: "discord.tickets.view", icon: "tickets" },
      { href: "/admin/discord/roles", label: "Automazioni nickname", permission: "discord.nickname.manage", icon: "roles" },
      { href: "/admin/discord/configuration?tab=canali", label: "Canali Discord", permission: "discord.configuration", icon: "channels" },
      { href: "/admin/discord/role-restoration", label: "Ripristino ruoli", permission: "discord.roles.restore", icon: "roles" },
      { href: "/admin/discord/access-control", label: "Accesso assistenza", permission: "discord.access", icon: "access" },
      { href: "/admin/automations", label: "Automazioni", permission: "admin.automations.manage", icon: "automation" },
    ],
  },
  {
    key: "organization",
    label: "Organizzazione",
    items: [
      { href: "/admin/roles", label: "Ruoli", permission: "admin.roles.manage", icon: "roles" },
      { href: "/admin/discord/configuration?tab=gerarchia", label: "Gerarchia", permission: "discord.configuration", icon: "hierarchy" },
      { href: "/admin/permissions", label: "Permessi", permission: "admin.permissions.manage", icon: "permissions" },
      { href: "/admin/roles?view=assignments", label: "Assegnazioni", permission: "admin.roles.manage", icon: "assignments" },
      { href: "/admin/users?management=1", label: "Responsabili", permission: "site.users.view", icon: "users" },
    ],
  },
  {
    key: "system",
    label: "Sistema",
    items: [
      { href: "/admin/logs", label: "Log", permission: "admin.logs.view", icon: "logs" },
      { href: "/admin/logs?type=SYSTEM", label: "Notifiche", permission: "admin.logs.view", icon: "notifications" },
      { href: "/admin/discord/configuration", label: "Configurazioni", permission: "discord.configuration", icon: "modules" },
      { href: "/admin/integrations", label: "Sincronizzazione", permission: "admin.integrations.manage", icon: "sync" },
      { href: "/admin/discord/modules", label: "Moduli", permission: "discord.modules", icon: "modules" },
      { href: "/admin/discord/staff", label: "Staff pannello", permission: "discord.staff", icon: "staff" },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
