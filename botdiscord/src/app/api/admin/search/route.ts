import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions";
import { ticketScope } from "@/server/ticket-access";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getCurrentUser();
  if (!user) return Response.json([], { status: 401, headers });
  const query = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) ?? "";
  if (query.length < 2) return Response.json([], { headers });

  const can = (permission: string) => hasPermission(user.permissions, permission);
  const contains = { contains: query, mode: "insensitive" as const };
  const memberMatch = [{ discordUsername: contains }, { discordId: contains }, { steamId: contains }, { steamHex: contains }, { icFirstName: contains }, { icLastName: contains }];
  const number = /^#?\d{1,9}$/.test(query) ? Number(query.replace("#", "")) : null;
  const ticketQuery = query.replace(/^#/, "");
  const [members, applications, tickets] = await Promise.all([
    can("site.users.view") ? db.member.findMany({
      where: { OR: memberMatch }, select: { id: true, discordUsername: true, discordId: true, icFirstName: true, icLastName: true },
      take: 6, orderBy: { id: "asc" },
    }) : [],
    can("site.whitelist.view") ? db.whitelistApplication.findMany({
      where: { OR: [{ id: contains }, { member: { OR: memberMatch } }] },
      select: { id: true, member: { select: { discordUsername: true, discordId: true } } },
      take: 6, orderBy: { createdAt: "desc" },
    }) : [],
    can("discord.tickets.view") ? ticketScope(user).then((scope) => db.ticket.findMany({
      where: { categoryId: scope.all ? undefined : { in: scope.categoryIds },
        OR: [{ ownerTag: contains }, { assignedToTag: contains }, ...(number === null ? [] : [{ number }])] },
      select: { id: true, number: true, category: { select: { label: true } } },
      take: 6, orderBy: { lastActivityAt: "desc" },
    })) : [],
  ]);
  return Response.json([
    ...members.map((member) => ({
      group: "Utenti", href: `/admin/users/${member.id}`, label: member.discordUsername ?? member.discordId ?? "Profilo utente",
      detail: [member.icFirstName, member.icLastName].filter(Boolean).join(" "),
    })),
    ...applications.map((application) => ({
      group: "Whitelist", href: `/admin/whitelist/${application.id}`, label: application.member.discordUsername ?? application.member.discordId ?? "Candidatura whitelist",
    })),
    ...tickets.map((ticket) => ({
      group: "Ticket", href: `/admin/tickets?q=${encodeURIComponent(number === null ? ticketQuery : String(ticket.number))}`,
      label: `#${String(ticket.number).padStart(4, "0")} · ${ticket.category.label}`,
    })),
  ], { headers });
}
