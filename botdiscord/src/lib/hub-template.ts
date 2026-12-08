export const HUB_CHANNEL_ID = "1579903549519696014";
export const HUB_COLOR = 0xa855f7;
export const HUB_BANNERS = ["riverside-hub.png", "ticket-assistenza.png", "modulo-assistenza.png", "recensioni-staff.png"] as const;

export const HUB_AREAS = [
  { key: "player", label: "PLAYER CENTER", button: "Accedi", description: "Gestisci le tue richieste, consulta le pratiche personali, verifica gli esiti e accedi ai servizi dedicati ai cittadini." },
  { key: "support", label: "SUPPORT CENTER", button: "Accedi", description: "Ricevi assistenza, apri un ticket, consulta le convocazioni e comunica con il nostro team." },
  { key: "justice", label: "JUSTICE CENTER", button: "Accedi", description: "Consulta i provvedimenti associati al tuo account, presenta ricorsi e richiedi una rivalutazione." },
  { key: "organization", label: "ORGANIZATION CENTER", button: "Accedi", description: "Area dedicata alla gestione delle fazioni, delle organizzazioni e delle relative comunicazioni ufficiali." },
  { key: "creator", label: "CREATOR CENTER", button: "Accedi", description: "Servizi dedicati esclusivamente agli streamer e ai content creator autorizzati di Riverside RP." },
  { key: "staff", label: "STAFF CONTROL", button: "Accedi", description: "Centro operativo riservato ai membri autorizzati dello staff." },
  { key: "profile", label: "MY RIVERSIDE", button: "Il mio profilo", description: "Consulta il tuo profilo, le tue richieste e tutte le comunicazioni che riguardano il tuo account." },
] as const;

export type HubArea = (typeof HUB_AREAS)[number]["key"];
export type HubTemplate = {
  title: string;
  tagline: string;
  intro: string;
  footer: string;
  banner: (typeof HUB_BANNERS)[number];
  color: string;
  readOnly: boolean;
  streamerRoleId: string;
  areas: { key: HubArea; label: string; description: string; button: string; visible: boolean; position: number }[];
};

const defaults: HubTemplate = {
  title: "RIVERSIDE HUB",
  tagline: "Una città. Infinite storie. Un unico sistema.",
  intro: "Benvenuto nel centro operativo ufficiale di Riverside RP. Da questa interfaccia puoi accedere a tutti i servizi disponibili per il tuo account.\n\nIl sistema riconoscerà automaticamente i tuoi ruoli e le tue autorizzazioni, mostrandoti le funzionalità a cui puoi accedere.",
  footer: "RIVERSIDE ROLEPLAY • ONE CITY. ONE SYSTEM.",
  banner: "riverside-hub.png",
  color: "#A855F7",
  readOnly: true,
  streamerRoleId: "1579487312004259897",
  areas: HUB_AREAS.map((area, position) => ({ ...area, visible: true, position })),
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function field(value: unknown, fallback: string, limit: number): string {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : fallback;
}

export function readHubTemplate(value: unknown): HubTemplate {
  const raw = record(value);
  const areas = Array.isArray(raw.areas) ? raw.areas.map(record) : [];
  return {
    title: field(raw.title, defaults.title, 80),
    tagline: field(raw.tagline, defaults.tagline, 150),
    intro: field(raw.intro, defaults.intro, 850),
    footer: field(raw.footer, defaults.footer, 100),
    banner: HUB_BANNERS.find((file) => file === raw.banner) ?? defaults.banner,
    color: typeof raw.color === "string" && /^#[\da-f]{6}$/i.test(raw.color) ? raw.color : defaults.color,
    readOnly: typeof raw.readOnly === "boolean" ? raw.readOnly : defaults.readOnly,
    streamerRoleId: typeof raw.streamerRoleId === "string" && /^\d{17,20}$/.test(raw.streamerRoleId) ? raw.streamerRoleId : defaults.streamerRoleId,
    areas: defaults.areas.map((area) => {
      const saved = areas.find((entry) => entry.key === area.key);
      return {
        ...area,
        label: field(saved?.label, area.label, 65),
        description: field(saved?.description, area.description, 210),
        button: field(saved?.button, area.button, 50),
        visible: saved?.visible !== false,
        position: typeof saved?.position === "number" && Number.isInteger(saved.position)
          ? Math.min(20, Math.max(0, saved.position)) : area.position,
      };
    }).sort((a, b) => a.position - b.position),
  };
}
