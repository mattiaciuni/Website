import { z } from "zod";
import { config } from "@/lib/config";

export const steamHexSchema = z
  .string()
  .trim()
  .min(6, "Inserisci uno Steam Hex valido (es. 110000112345678)")
  .max(30, "Steam Hex troppo lungo")
  .refine((value) => config.steamHexPattern.test(value), {
    message: "Formato Steam Hex non valido (es. 110000112345678 o steam:110000112345678)",
  });

export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Massimo ${max} caratteri`)
    .optional()
    .transform((v) => (v === "" ? undefined : v));

export const requiredText = (label: string, min = 2, max = 4000) =>
  z
    .string()
    .trim()
    .min(min, `${label}: minimo ${min} caratteri`)
    .max(max, `${label}: massimo ${max} caratteri`);

export const profileSchema = z.object({
  firstName: optionalText(80),
  lastName: optionalText(80),
  birthDate: optionalText(20),
  birthPlace: optionalText(120),
  residence: optionalText(160),
  nationality: optionalText(80),
  gender: optionalText(40),
  phone: optionalText(30),
  bio: optionalText(1500),
  rpExperienceHours: z.coerce.number().int().min(0).max(100000).default(0),
  previousServers: optionalText(1500),
  generalExperience: optionalText(2000),
  playedRoles: optionalText(1000),
  rulesKnowledge: optionalText(1500),
  motivation: optionalText(1500),
  weeklyAvailability: optionalText(300),
});

export const whitelistBaseSchema = z.object({
  icName: requiredText("Nome IC", 2, 80),
  icSurname: requiredText("Cognome IC", 2, 80),
  oocName: requiredText("Nome e cognome OOC", 3, 120),
  realAge: z.coerce.number().int().min(14, "Età non valida").max(99, "Età non valida"),
  characterAge: z.coerce.number().int().min(16, "Età personaggio non valida").max(99, "Età personaggio non valida"),
  steamHex: steamHexSchema,
  steamId: optionalText(30),
  fivemHours: z.coerce.number().int().min(0, "Ore non valide").max(100000, "Ore non valide"),
  rpExperience: requiredText("Esperienza Roleplay", 20, 2000),
  previousServers: optionalText(1500),
  playedRoles: requiredText("Ruoli interpretati", 5, 1200),
  motivation: requiredText("Motivazione", 30, 2500),
  weeklyAvailability: requiredText("Disponibilità settimanale", 3, 300),
  notes: optionalText(1500),
  acceptRules: z.literal("on", { errorMap: () => ({ message: "Devi accettare il regolamento" }) }),
});

export const tenderBaseSchema = z.object({
  icName: requiredText("Nome IC", 2, 80),
  icSurname: requiredText("Cognome IC", 2, 80),
  oocName: requiredText("Nome e cognome OOC", 3, 120),
  steamHex: steamHexSchema,
  steamId: optionalText(30),
  age: z.coerce.number().int().min(14, "Età non valida").max(99, "Età non valida"),
  rpHours: z.coerce.number().int().min(0, "Ore non valide").max(100000, "Ore non valide"),
  previousExperience: requiredText("Esperienze precedenti", 10, 2500),
  availability: requiredText("Disponibilità", 3, 300),
  motivation: requiredText("Motivazione", 30, 2500),
  skills: requiredText("Competenze", 5, 2500),
});

export const appointmentSchema = z.object({
  service: z.enum(["EMS", "LSPD"]),
  category: requiredText("Tipo di appuntamento", 3, 120),
  characterName: requiredText("Nome personaggio IC", 3, 120),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s()]{5,20}$/, "Numero di telefono non valido"),
  reason: requiredText("Motivazione", 10, 200),
  description: optionalText(2000),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida"),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Orario non valido"),
});

export const backgroundFieldLabels: Record<string, string> = {
  "personal.firstName": "Nome",
  "personal.lastName": "Cognome",
  "personal.birthDate": "Data di nascita",
  "personal.birthPlace": "Luogo di nascita",
  "personal.residence": "Residenza",
  "personal.nationality": "Nazionalità",
  "character.name": "Nome completo del personaggio",
  "character.age": "Età del personaggio",
  "character.height": "Altezza",
  "character.appearance": "Aspetto fisico",
  "character.personality": "Carattere",
  "character.strengths": "Pregi",
  "character.weaknesses": "Difetti",
  "character.fears": "Paure",
  "character.passions": "Passioni",
  "character.goals": "Obiettivi personali",
  "story.infancy": "Infanzia",
  "story.family": "Famiglia",
  "story.adolescence": "Adolescenza",
  "story.studies": "Studi",
  "story.work": "Esperienze lavorative",
  "story.events": "Eventi importanti",
  "story.transfer": "Trasferimento a Los Santos",
  "story.current": "Situazione attuale",
  "story.future": "Obiettivi futuri",
  "expectations.rpType": "Tipo di RP che vuoi svolgere",
  "expectations.ambitions": "Ambizioni",
  "expectations.relationships": "Rapporto con gli altri cittadini",
  "expectations.situations": "Situazioni che vorresti interpretare",
  "expectations.difficult": "Reazione a una situazione difficile",
};

export type BackgroundData = {
  personal: Record<string, string>;
  character: Record<string, string>;
  story: Record<string, string>;
  expectations: Record<string, string>;
};

export const emptyBackground: BackgroundData = {
  personal: {},
  character: {},
  story: {},
  expectations: {},
};

export function normalizeBackground(input: unknown): BackgroundData {
  const source = (input ?? {}) as Record<string, unknown>;
  const section = (key: keyof BackgroundData) => {
    const raw = source[key];
    if (!raw || typeof raw !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string") out[k] = v.slice(0, 8000);
    }
    return out;
  };
  return {
    personal: section("personal"),
    character: section("character"),
    story: section("story"),
    expectations: section("expectations"),
  };
}

export function missingBackgroundFields(data: BackgroundData): string[] {
  const missing: string[] = [];
  for (const path of Object.keys(backgroundFieldLabels)) {
    const [section, field] = path.split(".") as [keyof BackgroundData, string];
    const value = data[section]?.[field];
    if (!value || value.trim().length < 2) missing.push(backgroundFieldLabels[path]);
  }
  return missing;
}

export function backgroundCompleteness(data: BackgroundData) {
  const keys = Object.keys(backgroundFieldLabels);
  const filled = keys.filter((path) => {
    const [section, field] = path.split(".") as [keyof BackgroundData, string];
    return (data[section]?.[field] ?? "").trim().length >= 2;
  }).length;
  return { filled, total: keys.length, percent: Math.round((filled / keys.length) * 100) };
}

export const ALLOWED_UPLOAD_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function validateSteamHex(value: string) {
  return steamHexSchema.safeParse(value);
}
