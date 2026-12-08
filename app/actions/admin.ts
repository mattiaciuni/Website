"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { createNotification, dispatchEvent, staffEmbed, sendUserDM, COLORS, adminLink } from "@/lib/notify";
import { formatDate, humanStatus } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* BACKGROUND                                                          */
/* ------------------------------------------------------------------ */

export async function reviewBackground(input: {
  id: string;
  status: string;
  notes?: string;
}) {
  const actor = await assertPermission("backgrounds.review");
  const allowed = ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"];
  if (!allowed.includes(input.status)) {
    return { ok: false as const, error: "Stato non valido." };
  }

  const background = await prisma.background.findUnique({
    where: { id: input.id },
    include: { user: true },
  });
  if (!background) return { ok: false as const, error: "Background non trovato." };

  const notes = input.notes?.trim().slice(0, 3000) || null;

  const updated = await prisma.background.update({
    where: { id: background.id },
    data: {
      status: input.status,
      reviewNotes: notes,
      reviewedById: actor.id,
      reviewedAt: input.status === "IN_REVIEW" ? new Date() : background.reviewedAt ?? new Date(),
    },
  });

  const approved = input.status === "APPROVED";
  const rejected = input.status === "REJECTED";

  await createNotification({
    userId: background.userId,
    type: `background_${input.status.toLowerCase()}`,
    title: approved
      ? "Background approvato"
      : rejected
        ? "Background rifiutato"
        : input.status === "CHANGES_REQUESTED"
          ? "Modifiche richieste al background"
          : "Background in revisione",
    body:
      notes ||
      (approved
        ? "Il tuo background è stato approvato. Puoi procedere con la whitelist."
        : "Lo staff ha aggiornato lo stato del tuo background."),
    link: "/dashboard/background",
  });

  await sendUserDM(
    background.userId,
    background.user.discordId,
    staffEmbed({
      title: approved ? "Background approvato" : rejected ? "Background rifiutato" : "Aggiornamento background",
      description:
        notes ||
        (approved
          ? "Il tuo background è stato approvato su Riverside RP."
          : "Il tuo background è stato aggiornato dallo staff."),
      color: approved ? COLORS.success : rejected ? COLORS.danger : COLORS.warning,
      url: adminLink("/dashboard/background"),
      fields: [
        { name: "Personaggio", value: `${background.user.username}`, inline: true },
        { name: "Stato", value: humanStatus(input.status), inline: true },
      ],
    }),
    "background_review"
  );

  await logAudit({
    actorId: actor.id,
    action: `background_${input.status.toLowerCase()}`,
    entityType: "background",
    entityId: background.id,
    meta: { userId: background.userId, notes },
  });

  revalidatePath("/admin/background");
  revalidatePath(`/admin/background/${background.id}`);
  revalidatePath("/admin");
  void updated;
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* WHITELIST                                                           */
/* ------------------------------------------------------------------ */

export async function reviewWhitelist(input: {
  id: string;
  status: string;
  notes?: string;
  score?: number;
}) {
  const actor = await assertPermission("whitelist.review");
  const allowed = ["IN_REVIEW", "INTERVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"];
  if (!allowed.includes(input.status)) {
    return { ok: false as const, error: "Stato non valido." };
  }

  const application = await prisma.whitelistApplication.findUnique({
    where: { id: input.id },
    include: { user: true },
  });
  if (!application) return { ok: false as const, error: "Whitelist non trovata." };

  const notes = input.notes?.trim().slice(0, 4000) || null;
  const score =
    typeof input.score === "number" && Number.isFinite(input.score)
      ? Math.max(0, Math.min(1000, Math.round(input.score)))
      : application.score;

  await prisma.whitelistApplication.update({
    where: { id: application.id },
    data: {
      status: input.status,
      reviewNotes: notes,
      score,
      assignedReviewerId: actor.id,
      reviewedAt: application.reviewedAt ?? new Date(),
      decidedAt: ["APPROVED", "REJECTED"].includes(input.status) ? new Date() : null,
      submittedAt: application.submittedAt ?? new Date(),
    },
  });

  const approved = input.status === "APPROVED";
  const rejected = input.status === "REJECTED";

  await createNotification({
    userId: application.userId,
    type: `whitelist_${input.status.toLowerCase()}`,
    title: approved
      ? "Whitelist approvata"
      : rejected
        ? "Whitelist rifiutata"
        : input.status === "INTERVIEW"
          ? "Colloquio whitelist richiesto"
          : input.status === "CHANGES_REQUESTED"
            ? "Modifiche richieste alla whitelist"
            : "Whitelist in revisione",
    body:
      notes ||
      (approved
        ? "Complimenti! La tua whitelist è stata approvata. Benvenuto a Riverside RP."
        : "Lo staff ha aggiornato lo stato della tua whitelist."),
    link: "/dashboard/whitelist",
  });

  await sendUserDM(
    application.userId,
    application.user.discordId,
    staffEmbed({
      title: approved
        ? "Whitelist approvata"
        : rejected
          ? "Whitelist rifiutata"
          : "Aggiornamento whitelist",
      description:
        notes ||
        (approved
          ? "La tua whitelist è stata approvata. Benvenuto a Riverside RP!"
          : "La tua richiesta di whitelist è stata aggiornata."),
      color: approved ? COLORS.success : rejected ? COLORS.danger : COLORS.brand,
      url: adminLink("/dashboard/whitelist"),
      fields: [
        { name: "Riferimento", value: `\`${application.applicationNumber}\``, inline: true },
        { name: "Stato", value: humanStatus(input.status), inline: true },
        { name: "Punteggio", value: `${score}/${application.maxScore || "—"}`, inline: true },
      ],
    }),
    "whitelist_review"
  );

  await logAudit({
    actorId: actor.id,
    action: `whitelist_${input.status.toLowerCase()}`,
    entityType: "whitelist",
    entityId: application.id,
    meta: { applicationNumber: application.applicationNumber, status: input.status, score, notes },
  });

  revalidatePath("/admin/whitelist");
  revalidatePath(`/admin/whitelist/${application.id}`);
  revalidatePath("/admin");
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* CANDIDATURE BANDI                                                   */
/* ------------------------------------------------------------------ */

export async function reviewTenderApplication(input: {
  id: string;
  status: string;
  notes?: string;
}) {
  const actor = await assertPermission("applications.review");
  const allowed = ["IN_REVIEW", "INTERVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "ARCHIVED"];
  if (!allowed.includes(input.status)) {
    return { ok: false as const, error: "Stato non valido." };
  }

  const application = await prisma.tenderApplication.findUnique({
    where: { id: input.id },
    include: { user: true, tender: true },
  });
  if (!application) return { ok: false as const, error: "Candidatura non trovata." };

  if (input.status === "APPROVED") {
    const approvedCount = await prisma.tenderApplication.count({
      where: { tenderId: application.tenderId, status: "APPROVED", id: { not: application.id } },
    });
    if (approvedCount >= application.tender.slots) {
      return { ok: false as const, error: "Tutti i posti del bando sono già stati assegnati." };
    }
  }

  const notes = input.notes?.trim().slice(0, 4000) || null;

  await prisma.tenderApplication.update({
    where: { id: application.id },
    data: {
      status: input.status,
      reviewNotes: notes,
      assignedReviewerId: actor.id,
      decidedAt: ["APPROVED", "REJECTED", "ARCHIVED"].includes(input.status) ? new Date() : null,
    },
  });

  const approved = input.status === "APPROVED";
  const rejected = input.status === "REJECTED";

  await createNotification({
    userId: application.userId,
    type: `tender_${input.status.toLowerCase()}`,
    title: approved
      ? `Candidatura approvata — ${application.tender.name}`
      : rejected
        ? `Candidatura rifiutata — ${application.tender.name}`
        : `Aggiornamento candidatura — ${application.tender.name}`,
    body:
      notes ||
      (approved
        ? "Complimenti! La tua candidatura è stata approvata. Lo staff ti contatterà per i prossimi passi."
        : "Lo staff ha aggiornato lo stato della tua candidatura."),
    link: `/dashboard/candidature/${application.tender.slug}`,
  });

  await sendUserDM(
    application.userId,
    application.user.discordId,
    staffEmbed({
      title: approved
        ? `Candidatura approvata — ${application.tender.name}`
        : `Candidatura aggiornata — ${application.tender.name}`,
      description:
        notes ||
        (approved
          ? "La tua candidatura è stata approvata dallo staff di Riverside RP."
          : "La tua candidatura è stata aggiornata."),
      color: approved ? COLORS.success : rejected ? COLORS.danger : COLORS.brand,
      url: adminLink(`/dashboard/candidature/${application.tender.slug}`),
      fields: [
        { name: "Bando", value: application.tender.name, inline: true },
        { name: "Riferimento", value: `\`${application.applicationNumber}\``, inline: true },
        { name: "Stato", value: humanStatus(input.status), inline: true },
      ],
    }),
    "tender_review"
  );

  await logAudit({
    actorId: actor.id,
    action: `tender_${input.status.toLowerCase()}`,
    entityType: "tender_application",
    entityId: application.id,
    meta: { applicationNumber: application.applicationNumber, tender: application.tender.slug },
  });

  revalidatePath("/admin/candidature");
  revalidatePath(`/admin/candidature/${application.id}`);
  revalidatePath("/admin");
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* NOTE INTERNE                                                        */
/* ------------------------------------------------------------------ */

export async function addAdminNote(input: { userId: string; body: string }) {
  const actor = await assertPermission("users.view");
  const body = input.body.trim().slice(0, 4000);
  if (body.length < 2) return { ok: false as const, error: "La nota è troppo corta." };

  const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { id: true } });
  if (!user) return { ok: false as const, error: "Utente non trovato." };

  await prisma.adminNote.create({
    data: { subjectUserId: user.id, authorId: actor.id, content: body },
  });

  await logAudit({
    actorId: actor.id,
    action: "admin_note_created",
    entityType: "user",
    entityId: user.id,
    meta: { body: body.slice(0, 300) },
  });

  revalidatePath(`/admin/utenti/${user.id}`);
  return { ok: true as const };
}

export async function deleteAdminNote(id: string) {
  const actor = await assertPermission("users.manage");
  const note = await prisma.adminNote.findUnique({ where: { id } });
  if (!note) return { ok: false as const, error: "Nota non trovata." };

  await prisma.adminNote.delete({ where: { id } });
  await logAudit({
    actorId: actor.id,
    action: "admin_note_deleted",
    entityType: "user",
    entityId: note.subjectUserId ?? undefined,
    meta: { noteId: id },
  });

  revalidatePath(`/admin/utenti/${note.subjectUserId ?? ""}`);
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* UTENTI                                                              */
/* ------------------------------------------------------------------ */

export async function setUserSuspension(input: {
  userId: string;
  suspended: boolean;
  reason?: string;
}) {
  const actor = await assertPermission("users.manage");
  const target = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!target) return { ok: false as const, error: "Utente non trovato." };
  if (target.id === actor.id) {
    return { ok: false as const, error: "Non puoi sospendere il tuo stesso account." };
  }

  await prisma.user.update({
    where: { id: target.id },
    data: {
      isSuspended: input.suspended,
      suspensionReason: input.suspended ? input.reason?.trim().slice(0, 500) || null : null,
    },
  });

  if (input.suspended) {
    await prisma.session.deleteMany({ where: { userId: target.id } });
  }

  await createNotification({
    userId: target.id,
    type: input.suspended ? "account_suspended" : "account_unsuspended",
    title: input.suspended ? "Account sospeso" : "Account riattivato",
    body: input.suspended
      ? `Il tuo account è stato sospeso. Motivo: ${input.reason || "violazione del regolamento"}.`
      : "Il tuo account è stato riattivato. Puoi tornare a utilizzare il portale.",
    link: "/dashboard",
  });

  await logAudit({
    actorId: actor.id,
    action: input.suspended ? "user_suspended" : "user_unsuspended",
    entityType: "user",
    entityId: target.id,
    meta: { reason: input.reason ?? null },
  });

  revalidatePath("/admin/utenti");
  revalidatePath(`/admin/utenti/${target.id}`);
  return { ok: true as const };
}

export async function setUserVerification(input: {
  userId: string;
  status: string;
  message?: string;
}) {
  const actor = await assertPermission("users.manage");
  const allowed = ["UNVERIFIED", "VERIFIED", "FAILED", "UNAUTHORIZED"];
  if (!allowed.includes(input.status)) {
    return { ok: false as const, error: "Stato non valido." };
  }

  const target = await prisma.user.findUnique({ where: { id: input.userId } });
  if (!target) return { ok: false as const, error: "Utente non trovato." };

  await prisma.user.update({
    where: { id: target.id },
    data: {
      verificationStatus: input.status,
      verificationMessage: input.message?.trim().slice(0, 500) || null,
      verifiedAt: input.status === "VERIFIED" ? new Date() : null,
      lastVerificationAt: new Date(),
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "user_verification_changed",
    entityType: "user",
    entityId: target.id,
    meta: { status: input.status },
  });

  revalidatePath(`/admin/utenti/${target.id}`);
  revalidatePath("/admin/utenti");
  return { ok: true as const };
}

export async function setUserRole(input: {
  userId: string;
  roleId: string;
  assign: boolean;
}) {
  const actor = await assertPermission("users.manage");
  const [target, role] = await Promise.all([
    prisma.user.findUnique({ where: { id: input.userId } }),
    prisma.role.findUnique({ where: { id: input.roleId } }),
  ]);
  if (!target || !role) return { ok: false as const, error: "Utente o ruolo non trovato." };
  if (target.id === actor.id && role.key === "FOUNDER" && !input.assign) {
    return { ok: false as const, error: "Non puoi rimuovere il ruolo Founder a te stesso." };
  }

  if (input.assign) {
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: target.id, roleId: role.id } },
      update: {},
      create: { userId: target.id, roleId: role.id },
    });
  } else {
    await prisma.userRole.deleteMany({ where: { userId: target.id, roleId: role.id } });
  }

  await logAudit({
    actorId: actor.id,
    action: input.assign ? "user_role_assigned" : "user_role_removed",
    entityType: "user",
    entityId: target.id,
    meta: { role: role.key },
  });

  await createNotification({
    userId: target.id,
    type: "role_changed",
    title: "Ruolo aggiornato",
    body: input.assign
      ? `Ti è stato assegnato il ruolo ${role.name}.`
      : `Il ruolo ${role.name} è stato rimosso dal tuo account.`,
    link: "/dashboard",
  });

  revalidatePath(`/admin/utenti/${target.id}`);
  return { ok: true as const };
}

/* ------------------------------------------------------------------ */
/* APPUNTAMENTI                                                        */
/* ------------------------------------------------------------------ */

export async function reviewAppointment(input: {
  id: string;
  status: string;
  notes?: string;
}) {
  const actor = await assertPermission("appointments.manage");
  const allowed = ["CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED", "PENDING"];
  if (!allowed.includes(input.status)) {
    return { ok: false as const, error: "Stato non valido." };
  }

  const appointment = await prisma.appointment.findUnique({
    where: { id: input.id },
    include: { user: true },
  });
  if (!appointment) return { ok: false as const, error: "Appuntamento non trovato." };

  const servicePermission = appointment.service === "EMS" ? "appointments.ems" : "appointments.lspd";
  const canManageService =
    actor.permissions.includes(servicePermission) ||
    actor.permissions.includes("appointments.manage");
  if (!canManageService) {
    return { ok: false as const, error: "Non hai i permessi per questo servizio." };
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: {
      status: input.status,
      internalNotes: input.notes?.trim().slice(0, 3000) || appointment.internalNotes,
      assignedToId: actor.id,
    },
  });

  const confirmed = input.status === "CONFIRMED";
  const rejected = ["REJECTED", "CANCELLED"].includes(input.status);

  await createNotification({
    userId: appointment.userId,
    type: `appointment_${input.status.toLowerCase()}`,
    title: confirmed
      ? `Appuntamento confermato — ${appointment.service}`
      : rejected
        ? `Appuntamento annullato — ${appointment.service}`
        : `Appuntamento aggiornato — ${appointment.service}`,
    body:
      input.notes?.trim() ||
      `${appointment.reference} · ${formatDate(appointment.date)} alle ${appointment.startTime}.`,
    link: "/dashboard/appuntamenti",
  });

  await sendUserDM(
    appointment.userId,
    appointment.user.discordId,
    staffEmbed({
      title: confirmed
        ? `Appuntamento ${appointment.service} confermato`
        : `Appuntamento ${appointment.service} aggiornato`,
      description:
        input.notes?.trim() ||
        `Il tuo appuntamento è stato aggiornato dallo staff di Riverside RP.`,
      color: confirmed ? COLORS.success : rejected ? COLORS.danger : COLORS.brand,
      url: adminLink("/dashboard/appuntamenti"),
      fields: [
        { name: "Riferimento", value: `\`${appointment.reference}\``, inline: true },
        { name: "Data", value: `${formatDate(appointment.date)} · ${appointment.startTime}`, inline: true },
        { name: "Stato", value: humanStatus(input.status), inline: true },
      ],
    }),
    "appointment_review"
  );

  await logAudit({
    actorId: actor.id,
    action: `appointment_${input.status.toLowerCase()}`,
    entityType: "appointment",
    entityId: appointment.id,
    meta: { reference: appointment.reference, notes: input.notes ?? null },
  });

  revalidatePath("/admin/appuntamenti");
  revalidatePath("/admin");
  return { ok: true as const };
}

export async function createAppointmentBlock(input: {
  service: string;
  date: string;
  startTime: string;
  endTime: string;
  reason?: string;
}) {
  const actor = await assertPermission("appointments.manage");
  if (!["EMS", "LSPD"].includes(input.service)) {
    return { ok: false as const, error: "Servizio non valido." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return { ok: false as const, error: "Data non valida." };
  }
  const toMinute = (time: string) => {
    const [h, m] = time.split(":").map(Number);
    return h * 60 + m;
  };
  const startMinute = toMinute(input.startTime);
  const endMinute = toMinute(input.endTime);
  if (!Number.isFinite(startMinute) || !Number.isFinite(endMinute) || startMinute >= endMinute) {
    return { ok: false as const, error: "Intervallo orario non valido." };
  }

  const block = await prisma.appointmentBlock.create({
    data: {
      service: input.service,
      date: input.date,
      startMinute,
      endMinute,
      reason: input.reason?.trim().slice(0, 300) || null,
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "appointment_block_created",
    entityType: "appointment_block",
    entityId: block.id,
    meta: { service: input.service, date: input.date, startMinute, endMinute },
  });

  revalidatePath("/admin/appuntamenti");
  return { ok: true as const };
}

export async function deleteAppointmentBlock(id: string) {
  const actor = await assertPermission("appointments.manage");
  const block = await prisma.appointmentBlock.findUnique({ where: { id } });
  if (!block) return { ok: false as const, error: "Blocco non trovato." };

  await prisma.appointmentBlock.delete({ where: { id } });
  await logAudit({
    actorId: actor.id,
    action: "appointment_block_deleted",
    entityType: "appointment_block",
    entityId: id,
    meta: { service: block.service, date: block.date },
  });

  revalidatePath("/admin/appuntamenti");
  return { ok: true as const };
}

export async function updateAppointmentAvailability(input: {
  id: string;
  isActive: boolean;
}) {
  const actor = await assertPermission("appointments.manage");
  const availability = await prisma.appointmentAvailability.findUnique({ where: { id: input.id } });
  if (!availability) return { ok: false as const, error: "Fascia non trovata." };

  await prisma.appointmentAvailability.update({
    where: { id: input.id },
    data: { isActive: input.isActive },
  });

  await logAudit({
    actorId: actor.id,
    action: "appointment_availability_updated",
    entityType: "appointment_availability",
    entityId: input.id,
    meta: { isActive: input.isActive },
  });

  revalidatePath("/admin/appuntamenti");
  return { ok: true as const };
}

export async function dispatchTestNotification(channel: string, message: string) {
  const actor = await assertPermission("notifications.view");
  const allowed = ["admin", "applications", "whitelist", "ems", "lspd"] as const;
  if (!allowed.includes(channel as (typeof allowed)[number])) {
    return { ok: false as const, error: "Canale non valido." };
  }
  const text = message.trim().slice(0, 800) || "Test notifica dal pannello admin.";

  await dispatchEvent({
    staff: {
      channel: channel as (typeof allowed)[number],
      event: "test_notification",
      embed: staffEmbed({
        title: "Notifica di test",
        description: text,
        color: COLORS.brand,
        fields: [{ name: "Inviata da", value: actor.globalName || actor.username, inline: true }],
      }),
    },
  });

  await logAudit({
    actorId: actor.id,
    action: "test_notification",
    entityType: "notification",
    entityId: channel,
    meta: { message: text },
  });

  revalidatePath("/admin/notifiche");
  return { ok: true as const };
}
