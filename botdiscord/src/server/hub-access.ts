import { db } from "../lib/db";
import { readHubTemplate } from "../lib/hub-template";

export async function hubStreamerRoleId(guildId: string): Promise<string> {
  const panel = await db.hubPanel.findUnique({ where: { guildId }, select: { template: true } });
  return readHubTemplate(panel?.template).streamerRoleId;
}

export type HubActor = {
  discordId: string;
  roleIds: string[];
  permissions: Set<string>;
};

/** I ruoli collegati richiedono il ruolo Discord attuale; Administrator non è un bypass. */
export async function resolveHubActor(discordId: string, roleIds: string[], family = "hub."): Promise<HubActor> {
  const [member, roles] = await Promise.all([
    db.member.findUnique({
      where: { discordId },
      select: { assignments: { where: { active: true }, select: { roleId: true } }, overrides: true },
    }),
    db.managementRole.findMany({ where: { active: true } }),
  ]);
  const assigned = new Set(member?.assignments.map((entry) => entry.roleId));
  const byId = new Map(roles.map((role) => [role.id, role]));
  const permissions = new Set<string>();
  for (const role of roles) {
    if (role.discordRoleId ? !roleIds.includes(role.discordRoleId) : !assigned.has(role.id)) continue;
    const visited = new Set<string>();
    let current: typeof role | undefined = role;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      for (const permission of [...current.sitePermissions, ...current.discordPermissions]) {
        if (!permission.startsWith(family)) continue;
        if ((role.readOnly || current.readOnly)
          && (family !== "hub." ? permission !== `${family}view`
            : permission.endsWith(".claim") || permission.endsWith(".close") || permission.endsWith(".manage") || permission === "hub.configure")) continue;
        permissions.add(permission);
      }
      current = current.parentRoleId ? byId.get(current.parentRoleId) : undefined;
    }
  }
  for (const override of member?.overrides ?? []) {
    if (!override.permission.startsWith(family)) continue;
    if (override.effect === "DENY") permissions.delete(override.permission);
    else permissions.add(override.permission);
  }
  return { discordId, roleIds, permissions };
}

export async function hubTicketCategoryIds(actor: HubActor, ability: "view" | "claim" | "close"): Promise<string[]> {
  if (!actor.permissions.has("hub.tickets.view") || !actor.permissions.has(`hub.tickets.${ability}`)) return [];
  const categories = await db.ticketPermission.findMany({
    where: {
      discordRoleId: { in: actor.roleIds },
      canView: true,
      canViewOthers: true,
      ...(ability === "claim" ? { canClaim: true } : {}),
      ...(ability === "close" ? { canClose: true } : {}),
    },
    distinct: ["categoryId"],
    select: { categoryId: true },
  });
  return categories.map((entry) => entry.categoryId);
}

export async function canCloseHubTicket(actor: HubActor, ticketId: string): Promise<boolean> {
  const categoryIds = await hubTicketCategoryIds(actor, "close");
  return Boolean(await db.ticket.findFirst({
    where: { id: ticketId, categoryId: { in: categoryIds }, ownerId: { not: actor.discordId }, status: { not: "CLOSED" } },
    select: { id: true },
  }));
}
