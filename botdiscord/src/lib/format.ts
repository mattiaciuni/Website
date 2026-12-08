// Etichette e formattazione condivise tra pagine server e componenti client.

export const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: "Aperto",
  IN_PROGRESS: "In lavorazione",
  WAITING_USER: "In attesa utente",
  WAITING_STAFF: "In attesa staff",
  RESOLVED: "Risolto",
  CLOSED: "Chiuso",
};

export const PRIORITY_LABELS: Record<string, string> = {
  LOW: "Bassa",
  NORMAL: "Normale",
  HIGH: "Alta",
  URGENT: "Urgente",
};

export const LOG_TYPE_LABELS: Record<string, string> = {
  TICKET: "Ticket",
  STAFF: "Staff",
  USER: "Utente",
  SYSTEM: "Sistema",
  MODERATION: "Moderazione",
};

export const ACCESS_STATUS_LABELS: Record<string, string> = {
  PENDING: "In attesa",
  APPROVED: "Approvata",
  REJECTED: "Rifiutata",
  REVOKED: "Revocata",
};

export const MODULE_LABELS: Record<string, { label: string; description: string }> = {
  tickets: { label: "Ticket", description: "Apertura, gestione, claim, trascrizioni e chiusura ticket." },
  welcome: { label: "Benvenuto", description: "Messaggi di ingresso e uscita, ruoli iniziali, verifica." },
  support: { label: "Supporto", description: "Assistenza generale e canali dedicati." },
  partnership: { label: "Partnership", description: "Richieste di collaborazione tra community." },
  factions: { label: "Fazioni", description: "Gestione fazioni, segnalazioni e comunicazioni." },
  activities: { label: "Attività", description: "Concessionari, aziende e attività commerciali." },
  validation: { label: "Convalide", description: "Convalida identità, Steam Hex e whitelist." },
  ssteam: { label: "SS Team", description: "Segnalazioni interne riservate al team autorizzato." },
  donations: { label: "Donazioni", description: "Pacchetti, verifiche transazioni e storico richieste." },
  streamers: { label: "Streamer", description: "Registrazione streamer e notifiche live Twitch." },
  roles: { label: "Gestione ruoli", description: "Assegnazione e rimozione ruoli con log." },
  nicknames: { label: "Nickname automatici", description: "Prefissi automatici in base ai ruoli assegnati." },
  logging: { label: "Log centralizzato", description: "Registrazione di tutte le operazioni rilevanti." },
  moderation: { label: "Moderazione", description: "Ban, kick, timeout, warn e note amministrative." },
  automations: { label: "Automazioni", description: "Coda comandi, retry e operazioni programmate." },
  access_control: { label: "Accesso assistenza", description: "Modulo obbligatorio per accedere ai canali di assistenza." },
  assistance: { label: "Modulo assistenza", description: "Modulo Discord con modal, richieste staff e sincronizzazione ticket." },
};

export const MODULE_KEYS = Object.keys(MODULE_LABELS);

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function relativeTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = Date.now() - d.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "adesso";
  if (min < 60) return `${min} min fa`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} h fa`;
  const days = Math.floor(hours / 24);
  return `${days} g fa`;
}

export function truncate(value: string, length = 80): string {
  return value.length > length ? `${value.slice(0, length - 1)}…` : value;
}

export function toCsv(rows: Record<string, unknown>[], headers?: string[]): string {
  if (rows.length === 0) return "";
  const cols = headers ?? Object.keys(rows[0]);
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return `"${text.replace(/"/g, '""')}"`;
  };
  return [cols.join(","), ...rows.map((row) => cols.map((col) => escape(row[col])).join(","))].join("\r\n");
}
