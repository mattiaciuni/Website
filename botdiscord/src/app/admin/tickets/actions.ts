"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { canActOnCategory } from "@/server/ticket-access";
import { fdText } from "@/lib/formdata";

function refresh(): void {
  revalidatePath("/admin/tickets");
  revalidatePath("/admin/discord/tickets");
  revalidatePath("/admin");
}

export async function claimTicketAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets.claim");
  const ticketId = fdText(formData, "ticketId");
  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Ticket non trovato.");
  if (!(await canActOnCategory(actor, ticket.categoryId))) throw new Error("Non sei autorizzato su questa categoria.");
  if (ticket.assignedToId && ticket.assignedToId !== actor.discordId) {
    throw new Error(`Ticket già preso in carico da ${ticket.assignedToTag ?? "un altro operatore"}.`);
  }

  await enqueueBotCommand(
    "TICKET_CLAIM",
    { ticketId, actorTag: `${actor.displayName} (${actor.email})` },
    actor,
  );
  await panelLog({
    type: "TICKET",
    module: "tickets",
    action: "Ticket preso in carico dal pannello",
    description: `Ticket #${ticket.number} assegnato a ${actor.displayName}.`,
    actor,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId },
  });
  refresh();
}

export async function closeTicketAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.tickets.close");
  const ticketId = fdText(formData, "ticketId");
  const reason = fdText(formData, "reason") || "Chiuso dal pannello";
  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });
  if (!ticket) throw new Error("Ticket non trovato.");
  if (!(await canActOnCategory(actor, ticket.categoryId))) throw new Error("Non sei autorizzato su questa categoria.");
  if (ticket.status === "CLOSED") throw new Error("Il ticket è già chiuso.");

  await enqueueBotCommand("CLOSE_TICKET", { ticketId, reason }, actor);
  await panelLog({
    type: "TICKET",
    module: "tickets",
    action: "Chiusura ticket richiesta dal pannello",
    description: `Ticket #${ticket.number}: ${reason}`,
    actor,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId, before: ticket.status, after: "CLOSED" },
  });
  refresh();
}
