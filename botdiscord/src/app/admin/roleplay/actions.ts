"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fetchRecruitmentReviewer, isRecruitmentBando, reviewRecruitment } from "@/server/recruitment-review";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdOptional, fdText } from "@/lib/formdata";

function refresh(): void {
  revalidatePath("/admin/roleplay");
  revalidatePath("/admin");
}

export async function saveTenderAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.tenders.manage");
  const id = fdText(formData, "id");
  const title = fdText(formData, "title");
  if (!title) throw new Error("Titolo obbligatorio.");
  const deadlineRaw = fdText(formData, "deadline");
  const data = {
    title,
    department: fdText(formData, "department") || "Generale",
    description: fdOptional(formData, "description") ?? "",
    status: fdText(formData, "status") || "OPEN",
    deadline: deadlineRaw ? new Date(deadlineRaw) : null,
  };
  if (id) {
    await db.tender.update({ where: { id }, data });
  } else {
    await db.tender.create({ data: { ...data, createdById: actor.id } });
  }
  await panelLog({ type: "STAFF", module: "tenders", action: id ? "Bando aggiornato" : "Bando creato", description: `Bando "${title}" (${data.department}).`, actor, meta: { id, data } });
  refresh();
}

export async function setTenderStatusAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.tenders.manage");
  const id = fdText(formData, "id");
  const status = fdText(formData, "status") || "CLOSED";
  await db.tender.update({ where: { id }, data: { status } });
  await panelLog({ type: "STAFF", module: "tenders", action: "Stato bando aggiornato", description: `Bando ${id} → ${status}.`, actor, meta: { id, status } });
  refresh();
}

export async function createApplicationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.applications.manage");
  const type = fdText(formData, "type") || "STAFF";
  const applicantName = fdText(formData, "applicantName");
  if (!applicantName) throw new Error("Nome candidato obbligatorio.");
  const memberId = fdOptional(formData, "memberId");
  const application = await db.application.create({
    data: {
      type,
      applicantName,
      memberId,
      discordId: fdOptional(formData, "discordId"),
      answers: { note: fdOptional(formData, "note") ?? "" },
    },
  });
  if (memberId) await db.member.update({ where: { id: memberId }, data: { notes: fdOptional(formData, "note") ?? undefined } }).catch(() => null);
  await panelLog({ type: "STAFF", module: "applications", action: "Candidatura registrata", description: `Candidatura ${type} di ${applicantName}.`, actor, meta: { applicationId: application.id, type } });
  refresh();
}

export async function decideApplicationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.applications.manage");
  const id = fdText(formData, "id");
  const decision = fdText(formData, "decision") === "APPROVED" ? "APPROVED" : "REJECTED";
  const application = await db.application.findUnique({ where: { id }, include: { member: true } });
  if (!application) throw new Error("Candidatura non trovata.");

  if (isRecruitmentBando(application.type)) {
    await reviewRecruitment(id, decision, await fetchRecruitmentReviewer(actor.discordId, actor.displayName));
  } else await db.application.update({
    where: { id },
    data: { status: decision, reviewedAt: new Date(), reviewedByTag: `${actor.displayName} (${actor.email})` },
  });

  if (!isRecruitmentBando(application.type) && decision === "APPROVED" && application.member?.discordId) {
    await enqueueBotCommand(
      "RUN_AUTOMATIONS",
      {
        trigger: "APPLICATION_APPROVED",
        discordId: application.member.discordId,
        memberId: application.member.id,
        values: { applicationId: id, type: application.type },
      },
      actor,
    );
  }

  await panelLog({
    type: "STAFF",
    module: "applications",
    action: decision === "APPROVED" ? "Candidatura approvata" : "Candidatura rifiutata",
    description: `${application.type}: ${application.applicantName} → ${decision}.`,
    actor,
    targetId: application.discordId ?? application.member?.discordId ?? undefined,
    meta: { applicationId: id, before: application.status, after: decision },
  });
  refresh();
}

export async function saveFactionAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.factions.manage");
  const id = fdText(formData, "id");
  const name = fdText(formData, "name");
  if (!name) throw new Error("Nome fazione obbligatorio.");
  const data = {
    name,
    type: fdText(formData, "type") || "CRIMINALE",
    status: fdText(formData, "status") || "ACTIVE",
    leaderId: fdOptional(formData, "leaderId"),
    notes: fdOptional(formData, "notes"),
  };
  try {
    if (id) await db.faction.update({ where: { id }, data });
    else await db.faction.create({ data });
  } catch {
    throw new Error("Esiste già una fazione con questo nome.");
  }
  await panelLog({ type: "STAFF", module: "factions", action: id ? "Fazione aggiornata" : "Fazione creata", description: `Fazione "${name}" (${data.type}).`, actor, meta: { id, data } });
  refresh();
}

export async function setFactionStatusAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.factions.manage");
  const id = fdText(formData, "id");
  const status = fdText(formData, "status") || "ACTIVE";
  await db.faction.update({ where: { id }, data: { status } });
  await panelLog({ type: "STAFF", module: "factions", action: "Stato fazione aggiornato", description: `Fazione ${id} → ${status}.`, actor, meta: { id, status } });
  refresh();
}

export async function saveActivityAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.activities.manage");
  const title = fdText(formData, "title");
  if (!title) throw new Error("Titolo obbligatorio.");
  const dateRaw = fdText(formData, "scheduledAt");
  const activity = await db.activity.create({
    data: {
      title,
      type: fdText(formData, "type") || "EVENTO",
      scheduledAt: dateRaw ? new Date(dateRaw) : null,
      notes: fdOptional(formData, "notes"),
      createdById: actor.id,
    },
  });
  await panelLog({ type: "STAFF", module: "activities", action: "Attività creata", description: `"${title}" (${activity.type}).`, actor, meta: { activityId: activity.id } });
  refresh();
}

export async function setActivityStatusAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.activities.manage");
  const id = fdText(formData, "id");
  const status = fdText(formData, "status") || "DONE";
  await db.activity.update({ where: { id }, data: { status } });
  await panelLog({ type: "STAFF", module: "activities", action: "Stato attività aggiornato", description: `Attività ${id} → ${status}.`, actor, meta: { id, status } });
  refresh();
}

export async function saveAppointmentAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.appointments.manage");
  const applicantName = fdText(formData, "applicantName");
  const department = fdText(formData, "department") || "EMS";
  const scheduledRaw = fdText(formData, "scheduledAt");
  if (!applicantName || !scheduledRaw) throw new Error("Nome e data obbligatori.");
  const appointment = await db.appointment.create({
    data: {
      department,
      applicantName,
      memberId: fdOptional(formData, "memberId"),
      discordId: fdOptional(formData, "discordId"),
      reason: fdOptional(formData, "reason") ?? "",
      scheduledAt: new Date(scheduledRaw),
    },
  });
  await panelLog({ type: "STAFF", module: "appointments", action: "Appuntamento creato", description: `${department} · ${applicantName}.`, actor, meta: { appointmentId: appointment.id } });
  refresh();
}

export async function setAppointmentStatusAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.appointments.manage");
  const id = fdText(formData, "id");
  const status = fdText(formData, "status");
  if (!["SCHEDULED", "CONFIRMED", "COMPLETED", "CANCELLED"].includes(status)) throw new Error("Stato non valido.");
  const appointment = await db.appointment.update({ where: { id }, data: { status: status as never, handledByTag: `${actor.displayName} (${actor.email})` } });

  if (status === "CONFIRMED" && appointment.discordId) {
    await enqueueBotCommand(
      "RUN_AUTOMATIONS",
      {
        trigger: "APPOINTMENT_CONFIRMED",
        discordId: appointment.discordId,
        memberId: appointment.memberId ?? undefined,
        values: { appointmentId: id, department: appointment.department },
      },
      actor,
    );
  }

  await panelLog({ type: "STAFF", module: "appointments", action: "Stato appuntamento aggiornato", description: `${appointment.department} · ${appointment.applicantName} → ${status}.`, actor, meta: { appointmentId: id, status } });
  refresh();
}

export async function setApplicationStatusAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.applications.manage");
  const id = fdText(formData, "id");
  const status = fdText(formData, "status");
  if (status !== "PENDING" && status !== "APPROVED" && status !== "REJECTED") throw new Error("Stato candidatura non valido.");
  const application = await db.application.findUnique({ where: { id }, select: { type: true } });
  if (!application) throw new Error("Candidatura non trovata.");
  if (isRecruitmentBando(application.type)) await reviewRecruitment(id, status, await fetchRecruitmentReviewer(actor.discordId, actor.displayName));
  else await db.application.update({ where: { id }, data: { status, reviewedAt: new Date(), reviewedByTag: `${actor.displayName} (${actor.email})` } });
  await panelLog({ type: "STAFF", module: "applications", action: "Stato candidatura aggiornato", description: `Candidatura ${id} → ${status}.`, actor, meta: { id, status } });
  refresh();
}

