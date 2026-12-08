import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function formatDate(date: Date | string | null | undefined, withTime = false) {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

export function formatDateTime(date: Date | string | null | undefined) {
  return formatDate(date, true);
}

export function timeAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = Date.now() - d.getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "adesso";
  if (minutes < 60) return `${minutes} min fa`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h fa`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} g fa`;
  return formatDate(d);
}

export function discordAvatarUrl(user: {
  discordId: string;
  avatar?: string | null;
}) {
  if (user.avatar) {
    return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=128`;
  }
  const index = Number(BigInt(user.discordId || "0") % BigInt(5));
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function truncate(value: string, max = 120) {
  if (value.length <= max) return value;
  return value.slice(0, max).trimEnd() + "…";
}

export function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function humanStatus(status: string) {
  const map: Record<string, string> = {
    DRAFT: "Bozza",
    SUBMITTED: "Inviata",
    IN_REVIEW: "In revisione",
    INTERVIEW: "Colloquio richiesto",
    CHANGES_REQUESTED: "Modifiche richieste",
    APPROVED: "Approvata",
    REJECTED: "Rifiutata",
    ARCHIVED: "Archiviata",
    OPEN: "Aperto",
    CLOSED: "Chiuso",
    PENDING: "In attesa",
    CONFIRMED: "Confermato",
    CANCELLED: "Annullato",
    COMPLETED: "Completato",
    UNVERIFIED: "Non verificato",
    VERIFIED: "Verificato",
    FAILED: "Verifica fallita",
    UNAUTHORIZED: "Accesso non autorizzato",
  };
  return map[status] ?? status;
}

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

export function statusTone(status: string): StatusTone {
  if (["APPROVED", "VERIFIED", "COMPLETED", "OPEN", "CONFIRMED"].includes(status)) return "success";
  if (["REJECTED", "FAILED", "UNAUTHORIZED", "CANCELLED"].includes(status)) return "danger";
  if (["IN_REVIEW", "PENDING", "SUBMITTED", "INTERVIEW", "CHANGES_REQUESTED"].includes(status))
    return "warning";
  if (["DRAFT", "CLOSED", "ARCHIVED"].includes(status)) return "neutral";
  return "brand";
}

export function minuteToTime(minute: number) {
  const h = Math.floor(minute / 60)
    .toString()
    .padStart(2, "0");
  const m = (minute % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

export function timeToMinute(time: string) {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function formatMinutes(minute: number) {
  return minuteToTime(minute);
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function csvEscape(value: unknown) {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\n;]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(rows: Record<string, unknown>[], headers?: string[]) {
  if (rows.length === 0) return "";
  const cols = headers ?? Object.keys(rows[0]);
  const lines = [cols.join(";")];
  for (const row of rows) {
    lines.push(cols.map((c) => csvEscape(row[c])).join(";"));
  }
  return "\uFEFF" + lines.join("\r\n");
}
