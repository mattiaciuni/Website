"use server";

import { revalidatePath } from "next/cache";
import type { ApplicationStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { fetchRecruitmentReviewer, isRecruitmentBando, reviewRecruitment } from "@/server/recruitment-review";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { splitIds } from "@/lib/forms";
import { fdBool, fdOptional, fdText } from "@/lib/formdata";
import { json } from "@/lib/json";
import type { BandoQuestion } from "@/lib/bandi";

function refresh(): void {
  revalidatePath("/admin/discord/bandi");
  revalidatePath("/admin/discord");
}

function channelIdOrNull(formData: FormData, key: string): string | null {
  const value = fdOptional(formData, key);
  if (!value) return null;
  if (!/^\d{15,25}$/.test(value)) throw new Error("ID canale non valido.");
  return value;
}

function keyFromLabel(label: string): string {
  return label
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 40);
}

/** Righe: sezione | chiave | Etichetta | short/long | si/no */
function parseQuestions(value: string): BandoQuestion[] {
  const questions: BandoQuestion[] = [];
  for (const line of value.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split("|").map((part) => part.trim());
    let section = "";
    let rawKey = "";
    let rawLabel = "";
    let rawStyle = "";
    let rawRequired = "";
    if (parts.length >= 5) {
      [section, rawKey, rawLabel, rawStyle, rawRequired] = parts;
    } else {
      [rawKey, rawLabel, rawStyle, rawRequired] = parts;
    }
    const label = (rawLabel || rawKey || "").slice(0, 100);
    if (!label) continue;
    const key = (rawKey || keyFromLabel(label)).replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40) || keyFromLabel(label);
    questions.push({
      key,
      label,
      style: rawStyle?.toLowerCase() === "long" ? "long" : "short",
      required: !["no", "false", "0", "facoltativo"].includes((rawRequired ?? "si").toLowerCase()),
      section: section || undefined,
    });
  }
  if (questions.length === 0) throw new Error("Inserisci almeno una domanda.");
  return questions;
}

export async function saveBandoAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.bandi");
  const id = fdText(formData, "id");
  const config = await db.bandoConfig.findUnique({ where: { id } });
  if (!config) throw new Error("Bando non trovato.");

  const data = {
    label: fdText(formData, "label") || config.label,
    emoji: fdOptional(formData, "emoji"),
    title: fdText(formData, "title"),
    description: fdText(formData, "description"),
    questions: json(parseQuestions(fdText(formData, "questions"))),
    destinationChannelId: channelIdOrNull(formData, "destinationChannelId"),
    roleIds: splitIds(fdText(formData, "roleIds")),
    grantRoleIds: splitIds(fdText(formData, "grantRoleIds")),
    enabled: fdBool(formData, "enabled"),
    position: Math.max(Number(fdText(formData, "position")) || config.position, 0),
  };
  await db.bandoConfig.update({ where: { id }, data });
  await panelLog({
    type: "STAFF",
    module: "bandi",
    action: "Bando aggiornato",
    description: `Bando "${data.label}" aggiornato: ${data.enabled ? "aperto" : "chiuso"}, destinazione ${
      data.destinationChannelId ?? "predefinita"
    }, ${data.roleIds.length} ruoli da menzionare.`,
    actor,
    meta: { bandoId: id, key: config.key },
  });
  refresh();
}

export async function publishBandoPanelAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.bandi");
  const channelId = fdText(formData, "channelId");
  if (!/^\d{15,25}$/.test(channelId)) throw new Error("ID canale non valido.");
  await enqueueBotCommand("POST_BANDO_PANEL", { channelId }, actor);
  await panelLog({
    type: "STAFF",
    module: "bandi",
    action: "Pubblicazione pannello bandi",
    description: `Richiesta pubblicazione pannello bandi nel canale ${channelId}.`,
    actor,
    targetId: channelId,
  });
  refresh();
}

export async function reviewBandoApplicationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.bandi");
  const applicationId = fdText(formData, "applicationId");
  const status = fdText(formData, "status") as ApplicationStatus;
  if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) throw new Error("Stato non valido.");
  const application = await db.application.findUnique({ where: { id: applicationId } });
  if (!application) throw new Error("Candidatura non trovata.");
  const config = await db.bandoConfig.findUnique({ where: { key: application.type } });

  if (isRecruitmentBando(application.type)) {
    const reviewer = await fetchRecruitmentReviewer(actor.discordId, actor.displayName);
    await reviewRecruitment(applicationId, status, reviewer, { notes: fdOptional(formData, "reviewNotes") });
  } else {
  if (status === "APPROVED" && (config?.roleIds.length ?? 0) > 0) {
    const actorMember = actor.memberId ? await db.member.findUnique({ where: { id: actor.memberId } }) : null;
    const holdsRole = Boolean(actorMember?.discordRoleIds.some((roleId) => config!.roleIds.includes(roleId)));
    if (!holdsRole) {
      throw new Error("Solo chi possiede il ruolo dedicato a questo bando può approvarlo, da Discord o dal pannello.");
    }
  }

  await db.application.update({
    where: { id: application.id },
    data: {
      status,
      reviewedByTag: actor.displayName,
      reviewedAt: new Date(),
      reviewNotes: fdOptional(formData, "reviewNotes") ?? application.reviewNotes,
    },
  });
  if (status === "APPROVED" && application.status !== "APPROVED" && application.discordId) {
    for (const roleId of config?.grantRoleIds ?? []) {
      await enqueueBotCommand("ASSIGN_DISCORD_ROLE", { discordId: application.discordId, roleId }, actor);
    }
  }
  }

  await panelLog({
    type: "STAFF",
    module: "bandi",
    action:
      status === "APPROVED" ? "Candidatura approvata" : status === "REJECTED" ? "Candidatura rifiutata" : "Candidatura riaperta",
    description: `Candidatura ${application.type} di ${application.applicantName}: stato ${status} da ${actor.displayName}.`,
    actor,
    targetId: application.discordId ?? undefined,
    meta: { applicationId: application.id, status },
  });
  refresh();
}
