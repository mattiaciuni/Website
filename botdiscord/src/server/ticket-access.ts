import type { SessionUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { db } from "@/lib/db";

/**
 * Visibilità ticket per operatore: i ruoli gestionali collegati ai ruoli Discord
 * decidono quali categorie sono visibili. Chi configura il bot vede tutto; chi
 * usa i ruoli pannello storici (senza ruoli gestionali) mantiene l'accesso.
 */
export async function ticketScope(session: SessionUser): Promise<{ all: boolean; categoryIds: string[] }> {
  if (
    hasPermission(session.permissions, "discord.configuration") ||
    hasPermission(session.permissions, "discord.bot.configure") ||
    session.managementRoles.length === 0
  ) {
    return { all: true, categoryIds: [] };
  }

  const assignments = session.memberId
    ? await db.managementAssignment.findMany({
        where: { memberId: session.memberId, active: true },
        include: { role: true },
      })
    : [];
  const discordRoleIds = assignments
    .map((assignment) => assignment.role.discordRoleId)
    .filter((roleId): roleId is string => Boolean(roleId));
  if (discordRoleIds.length === 0) return { all: false, categoryIds: [] };

  const categories = await db.ticketCategory.findMany({ include: { permissions: true } });
  const categoryIds = categories
    .filter((category) => category.permissions.some((permission) => discordRoleIds.includes(permission.discordRoleId)))
    .map((category) => category.id);

  return { all: false, categoryIds };
}

export async function canActOnCategory(session: SessionUser, categoryId: string): Promise<boolean> {
  const scope = await ticketScope(session);
  return scope.all || scope.categoryIds.includes(categoryId);
}
