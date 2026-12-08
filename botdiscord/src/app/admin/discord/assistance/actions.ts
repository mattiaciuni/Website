"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { splitIds } from "@/lib/forms";
import { fdBool, fdOptional, fdText } from "@/lib/formdata";
import { json } from "@/lib/json";

function refresh(): void {
  revalidatePath("/admin/discord/assistance");
  revalidatePath("/admin/tickets");
  revalidatePath("/admin/discord");
  revalidatePath("/admin");
}

function channelIdOrNull(formData: FormData, key: string): string | null {
  const value = fdOptional(formData, key);
  if (!value) return null;
  if (!/^\d{15,25}$/.test(value)) throw new Error(`ID canale non valido per ${key}.`);
  return value;
}

function roleIdOrNull(formData: FormData, key: string): string | null {
  const value = fdOptional(formData, key);
  if (!value) return null;
  if (!/^\d{15,25}$/.test(value)) throw new Error(`ID ruolo non valido per ${key}.`);
  return value;
}

export type AssistanceQuestionInput = {
  key: string;
  label: string;
  style: "short" | "long";
  required: boolean;
  maxLength: number;
  placeholder?: string;
};

function keyFromLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 40);
}

/** Righe nel formato: chiave | Etichetta | short/long | si/no | lunghezza massima. */
function parseQuestionsText(value: string): AssistanceQuestionInput[] {
  const questions: AssistanceQuestionInput[] = [];
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [rawKey, rawLabel, rawStyle, rawRequired, rawMax] = trimmed.split("|").map((part) => part.trim());
    const label = (rawLabel || rawKey || "").slice(0, 45);
    if (!label) continue;
    const key = (rawKey || keyFromLabel(label)).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40) || keyFromLabel(label);
    const style = rawStyle?.toLowerCase() === "long" ? "long" : "short";
    const required = !["no", "false", "0", "facoltativo"].includes((rawRequired ?? "si").toLowerCase());
    const maxLength = Math.min(Math.max(Number(rawMax) || (style === "long" ? 1000 : 100), 1), 4000);
    questions.push({ key, label, style, required, maxLength });
  }
  if (questions.length === 0) throw new Error("Inserisci almeno una domanda del modulo.");
  if (questions.length > 5) throw new Error("Discord consente al massimo 5 domande per modal.");
  return questions;
}

export async function saveAssistanceConfigAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const before = await db.assistanceConfig.findUnique({ where: { id: "main" } });
  const questions = parseQuestionsText(fdText(formData, "questions"));

  const data = {
    enabled: fdBool(formData, "enabled"),
    channelId: channelIdOrNull(formData, "channelId"),
    destinationChannelId: channelIdOrNull(formData, "destinationChannelId"),
    staffRoleId: roleIdOrNull(formData, "staffRoleId"),
    staffRoleIds: splitIds(fdText(formData, "staffRoleIds")),
    assistanceChannelIds: splitIds(fdText(formData, "assistanceChannelIds")),
    calledChannelId: channelIdOrNull(formData, "calledChannelId"),
    adminChannelId: channelIdOrNull(formData, "adminChannelId"),
    ownerChannelId: channelIdOrNull(formData, "ownerChannelId"),
    adminRoleIds: splitIds(fdText(formData, "adminRoleIds")),
    ownerRoleIds: splitIds(fdText(formData, "ownerRoleIds")),
    baseRoleIds: splitIds(fdText(formData, "baseRoleIds")),
    title: fdText(formData, "title") || "MODULO ASSISTENZA",
    description: fdText(formData, "description"),
    buttonLabel: fdText(formData, "buttonLabel") || "RICHIEDI ASSISTENZA",
    confirmationMessage:
      fdText(formData, "confirmationMessage") || "La tua richiesta di assistenza è stata inviata allo staff.",
    questions: json(questions),
  };

  await db.assistanceConfig.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });
  await panelLog({
    type: "STAFF",
    module: "assistance",
    action: "Configurazione modulo assistenza aggiornata",
    description: `Apertura ${data.channelId ?? "—"}, destinazione ${data.destinationChannelId ?? "—"}, ruolo staff ${
      data.staffRoleId ?? "—"
    }, ${questions.length} domande, ${data.staffRoleIds.length} ruoli operatore aggiuntivi.`,
    actor,
    meta: {
      before: before ? { channelId: before.channelId, destinationChannelId: before.destinationChannelId } : null,
      after: { channelId: data.channelId, destinationChannelId: data.destinationChannelId, staffRoleId: data.staffRoleId },
    },
  });
  refresh();
}

export async function publishAssistancePanelAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const channelId = fdText(formData, "channelId") || fdOptional(formData, "channelId") || "";
  if (!/^\d{15,25}$/.test(channelId)) throw new Error("ID canale non valido.");
  await enqueueBotCommand("POST_ASSISTANCE_PANEL", { channelId }, actor);
  await panelLog({
    type: "STAFF",
    module: "assistance",
    action: "Pubblicazione pannello assistenza",
    description: `Richiesta pubblicazione del modulo assistenza nel canale ${channelId}.`,
    actor,
    targetId: channelId,
  });
  refresh();
}

export async function callUserAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const discordId = fdText(formData, "discordId").replace(/[<@!>]/g, "");
  if (!/^\d{15,25}$/.test(discordId)) throw new Error("Discord ID non valido.");
  const reason = fdText(formData, "reason") === "IN_GAME" ? "IN_GAME" : "DISCORD";
  const note = fdText(formData, "note") || null;
  await enqueueBotCommand("ASSISTANCE_CALL_USER", { discordId, reason, note }, actor);
  await panelLog({
    type: "USER",
    module: "assistance",
    action: "Chiamata staff richiesta dal pannello",
    description: `${discordId} chiamato dallo staff (${reason === "IN_GAME" ? "in gioco" : "su Discord"}).`,
    actor,
    targetId: discordId,
    meta: { reason, note },
  });
  refresh();
}

export async function revokeCalledAccessAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const accessId = fdText(formData, "accessId");
  const access = await db.assistanceAccess.findUnique({ where: { id: accessId } });
  if (!access) throw new Error("Accesso CHIAMATI non trovato.");
  await enqueueBotCommand("ASSISTANCE_UNCALL_USER", { accessId }, actor);
  await panelLog({
    type: "USER",
    module: "assistance",
    action: "Revoca accesso CHIAMATI richiesta",
    description: `Revoca dell'accesso al canale CHIAMATI per ${access.discordTag ?? access.discordId}.`,
    actor,
    targetId: access.discordId,
    targetTag: access.discordTag,
    meta: { accessId },
  });
  refresh();
}

export async function syncAssistanceChannelsAction(): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  await enqueueBotCommand("ASSISTANCE_SYNC_CHANNELS", {}, actor);
  await panelLog({
    type: "STAFF",
    module: "assistance",
    action: "Applicazione permessi canali assistenza",
    description: "Richiesta al bot di applicare i permessi ai canali assistenza, chiamati, admin e owner.",
    actor,
  });
  refresh();
}

export async function retryAssistanceDeliveryAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const requestId = fdText(formData, "requestId");
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata.");
  await enqueueBotCommand("ASSISTANCE_RETRY_DELIVERY", { requestId }, actor);
  await panelLog({
    type: "SYSTEM",
    module: "assistance",
    action: "Nuovo tentativo di consegna richiesta",
    description: `Richiesta ${String(request.number).padStart(4, "0")}: nuovo tentativo di consegna richiesto dal pannello.`,
    actor,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId },
  });
  refresh();
}

export async function claimAssistanceAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const requestId = fdText(formData, "requestId");
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata.");
  if (request.status === "CLOSED") throw new Error("La richiesta è già chiusa.");
  await enqueueBotCommand("ASSISTANCE_CLAIM", { requestId }, actor);
  await panelLog({
    type: "TICKET",
    module: "assistance",
    action: "Presa in carico richiesta assistenza dal pannello",
    description: `Richiesta ${String(request.number).padStart(4, "0")} assegnata a ${actor.displayName}.`,
    actor,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId },
  });
  refresh();
}

export async function closeAssistanceAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.assistance");
  const requestId = fdText(formData, "requestId");
  const reason = fdText(formData, "reason") || "Chiusa dal pannello";
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata.");
  if (request.status === "CLOSED") throw new Error("La richiesta è già chiusa.");
  await enqueueBotCommand("ASSISTANCE_CLOSE", { requestId, reason }, actor);
  await panelLog({
    type: "TICKET",
    module: "assistance",
    action: "Chiusura richiesta assistenza dal pannello",
    description: `Richiesta ${String(request.number).padStart(4, "0")}: ${reason}`,
    actor,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId, reason, before: request.status, after: "CLOSED" },
  });
  refresh();
}
