"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { appointmentSchema } from "@/lib/validation";
import { getAvailableSlots, isValidDateISO } from "@/lib/appointments";
import { nextAppointmentReference } from "@/lib/references";
import { createNotification, dispatchEvent, staffEmbed, COLORS, adminLink } from "@/lib/notify";
import { rateLimit } from "@/lib/rate-limit";
import { formatDate } from "@/lib/utils";

export async function fetchSlotsAction(service: string, date: string) {
  const user = await assertUser();
  if (!["EMS", "LSPD"].includes(service)) return { ok: false as const, error: "Servizio non valido." };
  if (!isValidDateISO(date)) return { ok: false as const, error: "Data non valida." };

  const limit = rateLimit(`slots:${user.id}`, 90, 60_000);
  if (!limit.ok) return { ok: false as const, error: "Troppe richieste. Attendi un momento." };

  const slots = await getAvailableSlots(service, date);
  return { ok: true as const, slots };
}

export async function createAppointmentAction(input: Record<string, string>) {
  const user = await assertUser();

  if (user.verificationStatus !== "VERIFIED") {
    return { ok: false as const, error: "Completa la verifica Discord prima di prenotare." };
  }

  const limit = rateLimit(`appointment:${user.id}`, 5, 10 * 60_000);
  if (!limit.ok) {
    return { ok: false as const, error: `Hai effettuato troppe prenotazioni. Riprova tra ${limit.retryAfter} secondi.` };
  }

  const parsed = appointmentSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Controlla i dati inseriti." };
  }

  const data = parsed.data;
  const slots = await getAvailableSlots(data.service, data.date);
  const slot = slots.find((s) => s.startTime === data.startTime);
  if (!slot) {
    return { ok: false as const, error: "Lo slot selezionato non è più disponibile. Scegline un altro." };
  }

  const reference = await nextAppointmentReference();

  try {
    await prisma.appointment.create({
      data: {
        reference,
        userId: user.id,
        service: data.service,
        category: data.category,
        characterName: data.characterName,
        phone: data.phone,
        discordId: user.discordId,
        reason: data.reason,
        description: data.description ?? null,
        date: data.date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        status: "PENDING",
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { ok: false as const, error: "Questo orario è appena stato prenotato da un altro cittadino." };
    }
    console.error("appointment create error", error);
    return { ok: false as const, error: "Prenotazione non riuscita. Riprova tra poco." };
  }

  await createNotification({
    userId: user.id,
    type: "appointment_created",
    title: `Appuntamento ${data.service} richiesto`,
    body: `La richiesta ${reference} per ${formatDate(data.date)} alle ${slot.startTime} è in attesa di conferma.`,
    link: "/dashboard/appuntamenti",
  });

  await dispatchEvent({
    staff: {
      channel: data.service === "EMS" ? "ems" : "lspd",
      event: "appointment_created",
      reference,
      embed: staffEmbed({
        title: `Nuovo appuntamento ${data.service}`,
        description: `**${data.characterName}** ha richiesto un appuntamento per **${data.category}**.`,
        color: data.service === "EMS" ? COLORS.success : COLORS.brand,
        url: adminLink("/admin/appuntamenti"),
        fields: [
          { name: "Riferimento", value: `\`${reference}\``, inline: true },
          { name: "Data", value: `${formatDate(data.date)} · ${slot.startTime}–${slot.endTime}`, inline: true },
          { name: "Discord", value: `\`${user.username}\``, inline: true },
          { name: "Telefono", value: data.phone, inline: true },
          { name: "Motivo", value: data.reason.slice(0, 1000), inline: false },
        ],
      }),
    },
  });

  await logAudit({
    actorId: user.id,
    action: "appointment_created",
    entityType: "appointment",
    entityId: reference,
    meta: { service: data.service, date: data.date, startTime: slot.startTime },
  });

  revalidatePath("/dashboard/appuntamenti");
  revalidatePath("/dashboard");
  revalidatePath("/admin/appuntamenti");

  return { ok: true as const, reference, startTime: slot.startTime, endTime: slot.endTime };
}

export async function cancelAppointmentFormAction(formData: FormData) {
  const user = await assertUser();
  const id = String(formData.get("id") || "");

  const appointment = await prisma.appointment.findUnique({ where: { id } });
  if (!appointment || appointment.userId !== user.id) {
    redirect("/dashboard/appuntamenti?errore=non_trovato");
  }
  if (!["PENDING", "CONFIRMED"].includes(appointment.status)) {
    redirect("/dashboard/appuntamenti?errore=stato");
  }

  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { status: "CANCELLED" },
  });

  await createNotification({
    userId: user.id,
    type: "appointment_cancelled",
    title: "Appuntamento annullato",
    body: `L'appuntamento ${appointment.reference} del ${formatDate(appointment.date)} alle ${appointment.startTime} è stato annullato.`,
    link: "/dashboard/appuntamenti",
  });

  await dispatchEvent({
    staff: {
      channel: appointment.service === "EMS" ? "ems" : "lspd",
      event: "appointment_cancelled",
      reference: appointment.reference,
      embed: staffEmbed({
        title: `Appuntamento ${appointment.service} annullato`,
        description: `Il cittadino **${appointment.characterName}** ha annullato l'appuntamento.`,
        color: COLORS.danger,
        fields: [
          { name: "Riferimento", value: `\`${appointment.reference}\``, inline: true },
          { name: "Data", value: `${formatDate(appointment.date)} · ${appointment.startTime}`, inline: true },
        ],
      }),
    },
  });

  await logAudit({
    actorId: user.id,
    action: "appointment_cancelled",
    entityType: "appointment",
    entityId: appointment.id,
    meta: { reference: appointment.reference },
  });

  revalidatePath("/dashboard/appuntamenti");
  redirect("/dashboard/appuntamenti?annullato=1");
}
