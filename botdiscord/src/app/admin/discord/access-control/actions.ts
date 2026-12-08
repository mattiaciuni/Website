"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { parseQuestionsText, splitIds } from "@/lib/forms";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";
import { json } from "@/lib/json";

function refresh(): void {
  revalidatePath("/admin/discord/access-control");
  revalidatePath("/admin/discord");
}

export async function ensureAccessRoleAction(): Promise<void> {
  const actor = await assertPermission("discord.access");
  await enqueueBotCommand("SETUP_ACCESS_ROLE", {}, actor);
  await panelLog({
    type: "STAFF",
    module: "access_control",
    action: "Creazione ruolo accesso richiesta",
    description: "Richiesta al bot di creare il ruolo ACCESSO ASSISTENZA.",
    actor,
  });
  refresh();
}

export async function saveAccessConfigAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const questions = parseQuestionsText(fdText(formData, "questions"));
  if (questions.length === 0) throw new Error("Il modulo deve contenere almeno una domanda.");

  await db.accessFormConfig.upsert({
    where: { id: "main" },
    create: {
      id: "main",
      title: fdText(formData, "title"),
      body: fdText(formData, "body"),
      buttonLabel: fdText(formData, "buttonLabel"),
      channelId: fdOptional(formData, "channelId"),
      grantedRoleId: fdOptional(formData, "grantedRoleId"),
      requiredRoleIds: splitIds(fdText(formData, "requiredRoleIds")),
      visibleChannelIds: splitIds(fdText(formData, "visibleChannelIds")),
      questions: json(questions),
      enabled: fdBool(formData, "enabled"),
      duplicateWindowHours: Math.max(fdNumber(formData, "duplicateWindowHours", 24), 1),
    },
    update: {
      title: fdText(formData, "title"),
      body: fdText(formData, "body"),
      buttonLabel: fdText(formData, "buttonLabel"),
      channelId: fdOptional(formData, "channelId"),
      grantedRoleId: fdOptional(formData, "grantedRoleId"),
      requiredRoleIds: splitIds(fdText(formData, "requiredRoleIds")),
      visibleChannelIds: splitIds(fdText(formData, "visibleChannelIds")),
      questions: json(questions),
      enabled: fdBool(formData, "enabled"),
      duplicateWindowHours: Math.max(fdNumber(formData, "duplicateWindowHours", 24), 1),
    },
  });

  await panelLog({
    type: "STAFF",
    module: "access_control",
    action: "Modulo accesso aggiornato",
    description: `Configurazione del modulo accesso assistenza aggiornata (${questions.length} domande).`,
    actor,
    meta: { questions: questions.length },
  });
  refresh();
}

export async function publishAccessPanelAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const channelId = fdText(formData, "channelId");
  if (!/^\d{15,25}$/.test(channelId)) throw new Error("ID canale non valido.");
  const config = await db.accessFormConfig.findUnique({ where: { id: "main" } });
  if (!config?.grantedRoleId) throw new Error("Configura il ruolo da assegnare prima di pubblicare il modulo.");
  await enqueueBotCommand("POST_ACCESS_PANEL", { channelId }, actor);
  await panelLog({
    type: "STAFF",
    module: "access_control",
    action: "Pubblicazione pannello accesso",
    description: `Richiesta pubblicazione modulo accesso nel canale ${channelId}.`,
    actor,
    targetId: channelId,
  });
  refresh();
}

export async function revokeAccessAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const requestId = fdText(formData, "requestId");
  const request = await db.accessRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata.");
  await enqueueBotCommand("ACCESS_REVOKE", { requestId }, actor);
  await panelLog({
    type: "USER",
    module: "access_control",
    action: "Revoca accesso richiesta",
    description: `Revoca accesso assistenza richiesta per ${request.discordTag}.`,
    actor,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId },
  });
  refresh();
}

export async function restoreAccessAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const requestId = fdText(formData, "requestId");
  const request = await db.accessRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata.");
  await enqueueBotCommand("ACCESS_RESTORE", { requestId }, actor);
  await panelLog({
    type: "USER",
    module: "access_control",
    action: "Ripristino accesso richiesto",
    description: `Ripristino accesso assistenza richiesto per ${request.discordTag}.`,
    actor,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId },
  });
  refresh();
}

export async function saveRevocationRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const id = fdText(formData, "id");
  const name = fdText(formData, "name");
  if (!name) throw new Error("Il nome della regola è obbligatorio.");
  const data = {
    name,
    type: fdText(formData, "type") || "ROLE_MISSING",
    roleId: fdOptional(formData, "roleId"),
    enabled: fdBool(formData, "enabled"),
  };
  if (id) {
    await db.accessRevocationRule.update({ where: { id }, data });
  } else {
    await db.accessRevocationRule.create({ data });
  }
  await panelLog({
    type: "STAFF",
    module: "access_control",
    action: "Regola di revoca salvata",
    description: `Regola di revoca "${name}" ${id ? "aggiornata" : "creata"}.`,
    actor,
    meta: data,
  });
  refresh();
}

export async function deleteRevocationRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.access");
  const id = fdText(formData, "id");
  const rule = await db.accessRevocationRule.findUnique({ where: { id } });
  if (!rule) throw new Error("Regola non trovata.");
  await db.accessRevocationRule.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "access_control",
    action: "Regola di revoca eliminata",
    description: `Eliminata la regola "${rule.name}".`,
    actor,
  });
  refresh();
}
