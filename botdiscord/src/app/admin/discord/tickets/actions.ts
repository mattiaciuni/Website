"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { parseFieldsText, parseReasonsText, splitIds } from "@/lib/forms";
import { normalizeKey } from "@/lib/discord-types";
import { json } from "@/lib/json";
import type { TicketPriority } from "@prisma/client";

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

function number(formData: FormData, key: string, fallback: number): number {
  const value = Number(formData.get(key));
  return Number.isFinite(value) ? value : fallback;
}

function checkbox(formData: FormData, key: string): boolean {
  return formData.get(key) === "on" || formData.get(key) === "true";
}

function refresh(): void {
  revalidatePath("/admin/discord/tickets");
  revalidatePath("/admin/discord");
}

export async function saveCategoryAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets");
  const id = text(formData, "id");
  const label = text(formData, "label");
  if (!label) throw new Error("Il nome della categoria è obbligatorio.");

  const key = normalizeKey(text(formData, "key") || label);
  if (!key) throw new Error("Chiave categoria non valida.");

  const fields = parseFieldsText(text(formData, "formFields")).slice(0, 5);
  const data = {
    key,
    label,
    description: text(formData, "description"),
    moduleKey: text(formData, "moduleKey") || "tickets",
    parentChannelId: text(formData, "parentChannelId") || null,
    supportRoleIds: splitIds(text(formData, "supportRoleIds")),
    staffRoleIds: splitIds(text(formData, "staffRoleIds")),
    emoji: text(formData, "emoji") || null,
    formFields: json(fields),
    reasons: json(parseReasonsText(text(formData, "reasons"))),
    priority: (text(formData, "priority") || "NORMAL") as TicketPriority,
    transcription: checkbox(formData, "transcription"),
    maxOpenPerUser: Math.max(number(formData, "maxOpenPerUser", 2), 1),
    position: number(formData, "position", 0),
    enabled: checkbox(formData, "enabled"),
  };

  if (id) {
    const current = await db.ticketCategory.findUnique({ where: { id } });
    if (!current) throw new Error("Categoria non trovata.");
    await db.ticketCategory.update({ where: { id }, data });
    await panelLog({
      type: "STAFF",
      module: "tickets",
      action: "Categoria ticket modificata",
      description: `Categoria "${current.label}" aggiornata (${fields.length} campi, ${data.supportRoleIds.length} ruoli supporto).`,
      actor,
      meta: { categoryId: id, key },
    });
  } else {
    const exists = await db.ticketCategory.findUnique({ where: { key } });
    if (exists) throw new Error(`Esiste già una categoria con chiave "${key}".`);
    const created = await db.ticketCategory.create({ data });
    await panelLog({
      type: "STAFF",
      module: "tickets",
      action: "Categoria ticket creata",
      description: `Creata la categoria "${label}" (chiave ${key}).`,
      actor,
      meta: { categoryId: created.id, key },
    });
  }
  refresh();
}

export async function deleteCategoryAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets");
  const id = text(formData, "id");
  const category = await db.ticketCategory.findUnique({ where: { id }, include: { _count: { select: { tickets: true } } } });
  if (!category) throw new Error("Categoria non trovata.");
  if (category._count.tickets > 0) {
    throw new Error("La categoria contiene ticket: disattivala invece di eliminarla.");
  }
  await db.ticketCategory.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "tickets",
    action: "Categoria ticket eliminata",
    description: `Eliminata la categoria "${category.label}".`,
    actor,
    meta: { categoryId: id, key: category.key },
  });
  refresh();
}

export async function postTicketPanelAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets");
  const channelId = text(formData, "channelId");
  if (!/^\d{15,25}$/.test(channelId)) throw new Error("ID canale non valido.");
  await enqueueBotCommand("POST_TICKET_PANEL", { channelId }, actor);
  await panelLog({
    type: "STAFF",
    module: "tickets",
    action: "Pubblicazione pannello ticket",
    description: `Richiesta pubblicazione pannello ticket nel canale ${channelId}.`,
    actor,
    targetId: channelId,
  });
  refresh();
}

export async function closeTicketAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets");
  const ticketId = text(formData, "ticketId");
  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Ticket non trovato.");
  if (ticket.status === "CLOSED") throw new Error("Il ticket è già chiuso.");
  await enqueueBotCommand("CLOSE_TICKET", { ticketId, reason: "Chiusura dal pannello web" }, actor);
  await panelLog({
    type: "TICKET",
    module: "tickets",
    action: "Chiusura ticket richiesta",
    description: `Richiesta chiusura ticket #${ticket.number} dal pannello web.`,
    actor,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId },
  });
  refresh();
}

export async function reopenTicketAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets");
  const ticketId = text(formData, "ticketId");
  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Ticket non trovato.");
  await enqueueBotCommand("REOPEN_TICKET", { ticketId }, actor);
  await panelLog({
    type: "TICKET",
    module: "tickets",
    action: "Riapertura ticket richiesta",
    description: `Richiesta riapertura ticket #${ticket.number} dal pannello web.`,
    actor,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId },
  });
  refresh();
}
