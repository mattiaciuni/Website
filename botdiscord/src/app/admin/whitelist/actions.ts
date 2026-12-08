"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";
import {
  createWhitelistApplication,
  decideWhitelistApplication,
  recordVoiceVerification,
  saveWhitelistSettings,
  type WhitelistDecision,
} from "@/server/whitelist";

function refresh(applicationId?: string): void {
  revalidatePath("/admin/whitelist");
  revalidatePath("/admin/whitelist/approved");
  revalidatePath("/admin/citizens");
  revalidatePath("/admin/users");
  revalidatePath("/profilo");
  if (applicationId) revalidatePath(`/admin/whitelist/${applicationId}`);
}

function permissionFor(decision: WhitelistDecision): string {
  if (decision === "APPROVED" || decision === "IN_REVIEW" || decision === "INTERVIEW") return "site.whitelist.approve";
  if (decision === "POSTPONED") return "site.whitelist.postpone";
  return "site.whitelist.reject";
}

export async function createWhitelistAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.whitelist.view");
  const memberId = fdText(formData, "memberId");
  const background = fdText(formData, "background");
  const ageRaw = fdText(formData, "age");
  if (!memberId || !background) throw new Error("Seleziona il cittadino e inserisci il background.");

  const result = await createWhitelistApplication({
    memberId,
    background,
    age: ageRaw ? Number(ageRaw) : null,
    actor,
  });

  const member = await db.member.findUnique({ where: { id: memberId } });
  await panelLog({
    type: "STAFF",
    module: "whitelist",
    action: result.autoRejected ? "Whitelist negata automaticamente" : "Richiesta whitelist registrata",
    description: result.autoRejected
      ? `Richiesta di ${member?.discordUsername ?? memberId} negata dal controllo età minima.`
      : `Nuova richiesta whitelist per ${member?.discordUsername ?? memberId}.`,
    actor,
    targetId: member?.discordId ?? memberId,
    targetTag: member?.discordUsername ?? memberId,
    meta: { applicationId: result.applicationId, memberId, age: ageRaw || null },
  });
  refresh(result.applicationId);
}

export async function decideWhitelistAction(formData: FormData): Promise<void> {
  const applicationId = fdText(formData, "applicationId");
  const raw = fdText(formData, "decision");
  const decision = (["APPROVED", "POSTPONED", "REJECTED", "IN_REVIEW", "INTERVIEW"] as const).includes(
    raw as WhitelistDecision,
  )
    ? (raw as WhitelistDecision)
    : null;
  if (!decision) throw new Error("Decisione non valida.");
  const actor = await assertPermission(permissionFor(decision));

  const application = await db.whitelistApplication.findUnique({
    where: { id: applicationId },
    include: { member: true },
  });
  if (!application) throw new Error("Richiesta non trovata.");

  const flaming = fdBool(formData, "flaming");
  const result = await decideWhitelistApplication({
    applicationId,
    decision,
    actorTag: `${actor.displayName} (${actor.email})`,
    actor,
    notes: fdOptional(formData, "notes"),
    postponeReason: fdOptional(formData, "postponeReason"),
    postponeTopics: fdOptional(formData, "postponeTopics"),
    postponeHours: formData.has("postponeHours") ? fdNumber(formData, "postponeHours", 24) : null,
    rejectionReason: fdOptional(formData, "rejectionReason"),
    flaming,
  });

  await panelLog({
    type: "STAFF",
    module: "whitelist",
    action:
      decision === "APPROVED"
        ? "Whitelist approvata"
        : decision === "POSTPONED"
          ? "Whitelist rimandata"
          : decision === "REJECTED"
            ? "Whitelist negata"
            : `Whitelist · ${decision === "INTERVIEW" ? "colloquio richiesto" : "presa in valutazione"}`,
    description: `Richiesta di ${application.member.discordUsername ?? application.memberId}: ${decision}.`,
    actor,
    targetId: application.member.discordId ?? application.memberId,
    targetTag: application.member.discordUsername ?? application.memberId,
    meta: {
      applicationId,
      decision,
      before: application.status,
      flaming,
      reason: result.decision === "REJECTED" ? fdOptional(formData, "rejectionReason") : fdOptional(formData, "postponeReason"),
      retryAt: result.retryAt?.toISOString() ?? null,
      notificationQueued: result.notificationQueued,
    },
  });
  refresh(applicationId);
  redirect(`/admin/whitelist/${applicationId}`);
}

export async function recordVoiceAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.whitelist.voice");
  const applicationId = fdText(formData, "applicationId");
  const status = fdText(formData, "voiceStatus");
  if (!["NOT_VERIFIED", "PASSED", "FAILED"].includes(status)) throw new Error("Esito voce bianca non valido.");
  const application = await db.whitelistApplication.findUnique({
    where: { id: applicationId },
    include: { member: true },
  });
  if (!application) throw new Error("Richiesta non trovata.");

  const result = await recordVoiceVerification({
    applicationId,
    status: status as "NOT_VERIFIED" | "PASSED" | "FAILED",
    actorTag: `${actor.displayName} (${actor.email})`,
    actor,
    notes: fdOptional(formData, "voiceNotes"),
    failReason: fdOptional(formData, "voiceFailReason"),
  });

  await panelLog({
    type: "STAFF",
    module: "whitelist",
    action: "Verifica voce bianca",
    description: `Voce bianca di ${application.member.discordUsername ?? application.memberId}: ${status}.`,
    actor,
    targetId: application.member.discordId ?? application.memberId,
    targetTag: application.member.discordUsername ?? application.memberId,
    meta: { applicationId, status, autoRejected: result.autoRejected },
  });
  refresh(applicationId);
}

export async function updateWhitelistDetailsAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.whitelist.approve");
  const applicationId = fdText(formData, "applicationId");
  const ageRaw = fdOptional(formData, "age");
  const interviewRaw = fdOptional(formData, "interviewAt");
  const application = await db.whitelistApplication.findUnique({
    where: { id: applicationId },
    include: { member: true },
  });
  if (!application) throw new Error("Richiesta non trovata.");
  const age = ageRaw ? Math.min(Math.max(Number(ageRaw), 0), 120) : null;
  const interviewAt = interviewRaw ? new Date(interviewRaw) : null;
  if (interviewAt && Number.isNaN(interviewAt.getTime())) throw new Error("Data colloquio non valida.");

  await db.whitelistApplication.update({ where: { id: applicationId }, data: { age, interviewAt } });
  if (age !== null) await db.member.update({ where: { id: application.memberId }, data: { declaredAge: age } });
  await panelLog({
    type: "STAFF",
    module: "whitelist",
    action: "Dati colloquio aggiornati",
    description: `Età ${age ?? "non registrata"}; colloquio ${interviewAt ? interviewAt.toLocaleString("it-IT") : "non programmato"}.`,
    actor,
    targetId: application.member.discordId ?? application.memberId,
    targetTag: application.member.discordUsername ?? application.memberId,
    meta: { applicationId, age, interviewAt: interviewAt?.toISOString() ?? null },
  });
  refresh(applicationId);
}

export async function saveWhitelistSettingsAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.whitelist.settings");
  const minAge = fdNumber(formData, "minAge", 16);
  const defaultPostponeHours = fdNumber(formData, "defaultPostponeHours", 24);
  const voiceRequired = fdBool(formData, "voiceRequired");
  await saveWhitelistSettings({ minAge, defaultPostponeHours, voiceRequired });
  await panelLog({
    type: "STAFF",
    module: "whitelist",
    action: "Impostazioni whitelist aggiornate",
    description: `Età minima ${minAge}, attesa predefinita ${defaultPostponeHours} ore, voce bianca ${voiceRequired ? "obbligatoria" : "facoltativa"}.`,
    actor,
    meta: { minAge, defaultPostponeHours, voiceRequired },
  });
  refresh();
}

export async function publishWhitelistPanelsAction(): Promise<void> {
  const actor = await assertPermission("site.whitelist.settings");
  await enqueueBotCommand("POST_WHITELIST_PANELS", {}, actor);
  refresh();
}
