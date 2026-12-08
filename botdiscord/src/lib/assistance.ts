export type AssistanceQuestion = {
  key: string;
  label: string;
  style: "short" | "long";
  required: boolean;
  maxLength: number;
  placeholder?: string;
};

export const DEFAULT_ASSISTANCE_QUESTIONS: AssistanceQuestion[] = [
  { key: "icName", label: "Nome e Cognome RP", style: "short", required: true, maxLength: 100 },
  { key: "steamName", label: "Nome Steam", style: "short", required: true, maxLength: 100 },
  { key: "reason", label: "Motivo", style: "long", required: true, maxLength: 1000 },
  { key: "hasClip", label: "Clip si/no", style: "short", required: true, maxLength: 10, placeholder: "Sì / No" },
];

export const ASSISTANCE_DEFAULTS = {
  channelId: "1579487315074748448",
  destinationChannelId: "1579599492477354006",
  staffRoleId: "1579487312004259894",
  supportCategoryKey: "supporto",
  assistanceChannelIds: ["1579487315074748451", "1579487315074748452"],
  calledChannelId: "1579487315074748450",
  adminChannelId: "1579487315322081458",
  ownerChannelId: "1579487315322081459",
  adminRoleIds: ["1579487312021291024", "1579487312021291023", "1579487312021291025"],
  ownerRoleIds: ["1579487312029417527", "1579487312029417526", "1579487312029417529"],
  baseRoleIds: ["1579487311996002326"],
};

export const ASSISTANCE_CALL_REASONS: Record<string, string> = {
  DISCORD: "Taggato su Discord",
  IN_GAME: "Chiamato in gioco",
};

export const ASSISTANCE_STATUS_LABELS: Record<string, string> = {
  PENDING: "In attesa",
  IN_PROGRESS: "In lavorazione",
  WAITING_INFO: "In attesa informazioni",
  CLOSED: "Chiusa",
};

/** Normalizza le domande salvate in configurazione (massimo 5, limite Discord). */
export function parseAssistanceQuestions(value: unknown): AssistanceQuestion[] {
  if (!Array.isArray(value) || value.length === 0) return DEFAULT_ASSISTANCE_QUESTIONS;
  const questions: AssistanceQuestion[] = [];
  for (const raw of value.slice(0, 5)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const label = String(item.label ?? "").trim();
    if (!label) continue;
    const key = String(item.key ?? label)
      .replace(/[^a-zA-Z0-9_]/g, "")
      .slice(0, 40);
    if (!key) continue;
    questions.push({
      key,
      label: label.slice(0, 45),
      style: item.style === "long" ? "long" : "short",
      required: item.required !== false,
      maxLength: Math.min(Math.max(Number(item.maxLength) || (item.style === "long" ? 1000 : 100), 1), 4000),
      ...(item.placeholder ? { placeholder: String(item.placeholder).slice(0, 100) } : {}),
    });
  }
  return questions.length > 0 ? questions : DEFAULT_ASSISTANCE_QUESTIONS;
}
