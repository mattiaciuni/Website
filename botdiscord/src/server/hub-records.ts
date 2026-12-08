import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "../lib/db";
import { hubTicketCategoryIds, type HubActor } from "./hub-access";

export const HUB_PAGE_SIZE = 6;
const page = (offset: number) => ({ skip: offset * HUB_PAGE_SIZE, take: HUB_PAGE_SIZE + 1 });
export const personalTickets = (discordId: string, validations = false) => ({
  ownerId: discordId,
  ...(validations ? { category: { key: "convalida" } } : {}),
});

export async function hubPlayerSummary(discordId: string) {
  const [profile, tickets, requests, calls, unread] = await Promise.all([
    db.member.findUnique({ where: { discordId }, select: { icFirstName: true, icLastName: true, whitelistStatus: true, verificationStatus: true } }),
    db.ticket.count({ where: { ownerId: discordId, status: { notIn: ["CLOSED", "RESOLVED"] } } }),
    db.assistanceRequest.count({ where: { discordId, status: { not: "CLOSED" } } }),
    db.assistanceAccess.count({ where: { discordId, active: true } }),
    db.hubNotification.count({ where: { discordId, readAt: null } }),
  ]);
  return { profile, tickets, requests, calls, unread };
}

export function listHubTickets(where: Prisma.TicketWhereInput, offset = 0) {
  return db.ticket.findMany({
    where, ...page(offset), orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      id: true, number: true, status: true, priority: true, createdAt: true, channelId: true,
      assignedToId: true, assignedToTag: true, category: { select: { label: true } },
      hubFeedback: { select: { rating: true } },
    },
  });
}

export function listHubNotifications(discordId: string, offset: number, unread: boolean) {
  return db.hubNotification.findMany({
    where: { discordId, ...(unread ? { readAt: null } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...page(offset),
  });
}

export function readHubNotifications(discordId: string, id?: string) {
  return db.hubNotification.updateMany({ where: { discordId, readAt: null, ...(id ? { id } : {}) }, data: { readAt: new Date() } });
}

export function recordHubNotification(input: { eventKey: string; discordId: string; title: string; body: string; ticketId?: string }) {
  return db.hubNotification.upsert({ where: { eventKey: input.eventKey }, update: {}, create: input });
}

export async function searchHubPlayers(actor: HubActor, query: string) {
  if (!actor.permissions.has("hub.players.search")) return [];
  const term = query.trim().slice(0, 100);
  if (term.length < 2) return [];
  const words = term.split(/\s+/).slice(0, 4);
  const number = /^#?\d{1,9}$/.test(term) ? Number(term.replace(/^#/, "")) : null;
  const categories = number === null ? [] : await hubTicketCategoryIds(actor, "view");
  return db.$transaction(async (tx) => {
    const ticket = number === null ? null : await tx.ticket.findFirst({
      where: { number, categoryId: { in: categories } }, select: { ownerId: true },
    });
    return tx.member.findMany({
      where: { OR: [
        { id: term }, { discordId: term }, { steamId: term }, { steamHex: { equals: term, mode: "insensitive" } },
        { discordUsername: { contains: term, mode: "insensitive" } },
        { AND: words.map((word) => ({ OR: [{ icFirstName: { contains: word, mode: "insensitive" } }, { icLastName: { contains: word, mode: "insensitive" } }] })) },
        ...(ticket ? [{ discordId: ticket.ownerId }] : []),
      ] },
      orderBy: { id: "asc" }, take: HUB_PAGE_SIZE,
      select: { discordId: true, discordUsername: true, icFirstName: true, icLastName: true, whitelistStatus: true },
    });
  });
}

export async function claimHubTicket(actor: HubActor, ticketId: string, tag: string, origin: "discord" | "web") {
  const categoryIds = await hubTicketCategoryIds(actor, "claim");
  return db.$transaction(async (tx) => {
    const ticket = await tx.ticket.findFirst({
      where: { id: ticketId, categoryId: { in: categoryIds }, ownerId: { not: actor.discordId } },
      select: { status: true, number: true, ownerId: true, channelId: true },
    });
    if (!ticket) return { status: "DENIED" } as const;
    const status = ticket.status === "OPEN" ? "IN_PROGRESS" : ticket.status;
    const claimed = await tx.ticket.updateMany({
      where: { id: ticketId, assignedToId: null, assignedToTag: null, status: { equals: ticket.status, notIn: ["CLOSED", "RESOLVED"] } },
      data: { assignedToId: actor.discordId, assignedToTag: tag, status },
    });
    if (!claimed.count) return { status: "CONFLICT" } as const;
    const operationId = randomUUID();
    await tx.ticketEvent.create({ data: { ticketId, type: "CLAIM", actorId: actor.discordId, actorTag: tag, detail: `Presa in carico dal Riverside Hub (${origin})` } });
    await tx.logEntry.create({ data: {
      eventId: operationId, type: "TICKET", module: "hub", action: "Ticket preso in carico",
      description: `Presa in carico ticket #${ticket.number}`, actorId: actor.discordId, actorTag: tag,
      targetId: ticket.ownerId, meta: { ticketId, origin, roles: actor.roleIds, previousStatus: ticket.status, status },
    } });
    await tx.hubNotification.create({ data: {
      eventKey: `ticket.claim:${operationId}`, discordId: ticket.ownerId, ticketId,
      title: `Ticket #${ticket.number} preso in carico`, body: "Un operatore si sta occupando della tua richiesta.",
    } });
    if (ticket.channelId) await tx.botCommand.create({ data: { type: "TICKET_REFRESH_PANEL", payload: { ticketId } } });
    return { status: "OK", operationId } as const;
  });
}

export async function rateHubTicket(discordId: string, ticketId: string, rating: number, comment: string) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return "DENIED";
  try {
    return await db.$transaction(async (tx) => {
      const ticket = await tx.ticket.findFirst({
        where: { id: ticketId, ownerId: discordId, status: "CLOSED" },
        select: { id: true, assignedToId: true, categoryId: true },
      });
      if (!ticket) return "DENIED";
      const saved = await tx.hubTicketFeedback.createMany({ skipDuplicates: true, data: {
        ticketId: ticket.id, discordId, operatorId: ticket.assignedToId, categoryId: ticket.categoryId,
        rating, comment: comment.trim().slice(0, 800) || null,
      } });
      return saved.count ? "OK" : "DUPLICATE";
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") return "RETRY";
    throw error;
  }
}
