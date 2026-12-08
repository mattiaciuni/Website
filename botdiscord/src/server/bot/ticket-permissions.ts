import { PermissionFlagsBits, type GuildMember } from "discord.js";
import type { TicketPermission } from "@prisma/client";
import { db } from "../../lib/db";

export type TicketAbility =
  | "view"
  | "open"
  | "viewOthers"
  | "reply"
  | "claim"
  | "close"
  | "reopen"
  | "transcribe"
  | "addParticipants"
  | "priority"
  | "archive";

const FIELD: Record<TicketAbility, keyof TicketPermission> = {
  view: "canView",
  open: "canOpen",
  viewOthers: "canViewOthers",
  reply: "canReply",
  claim: "canClaim",
  close: "canClose",
  reopen: "canReopen",
  transcribe: "canTranscribe",
  addParticipants: "canAddParticipants",
  priority: "canChangePriority",
  archive: "canArchive",
};

type CategoryScope = { id: string; supportRoleIds: string[]; staffRoleIds: string[] };

/**
 * Ruoli che possono vedere i ticket della categoria.
 * Se non sono configurati permessi espliciti si usano i ruoli supporto/staff.
 */
export async function visibleRoleIdsFor(category: CategoryScope): Promise<string[]> {
  const rows = await db.ticketPermission.findMany({ where: { categoryId: category.id, canView: true, canViewOthers: true } });
  if (rows.length === 0) {
    return [...new Set([...category.supportRoleIds, ...category.staffRoleIds])].filter(Boolean);
  }
  return [...new Set(rows.map((row) => row.discordRoleId))];
}

/**
 * Verifica un'azione su una categoria ticket.
 * Con permessi configurati solo i ruoli autorizzati possono agire:
 * nessun accesso implicito ai reparti non autorizzati.
 */
export async function memberCan(
  member: GuildMember,
  category: CategoryScope,
  ability: TicketAbility,
): Promise<boolean> {
  if (member.id === member.guild.ownerId) return true;
  if (member.permissions.has(PermissionFlagsBits.ManageChannels)) return true;

  const memberRoles = new Set(member.roles.cache.keys());
  const rows = await db.ticketPermission.findMany({ where: { categoryId: category.id } });

  if (rows.length === 0) {
    const staff = [...category.supportRoleIds, ...category.staffRoleIds].some((id) => memberRoles.has(id));
    if (ability === "view" || ability === "reply" || ability === "open" || ability === "viewOthers") return true;
    return staff;
  }

  const own = rows.filter((row) => memberRoles.has(row.discordRoleId));
  if (own.length === 0) return false;
  const field = FIELD[ability];
  return own.some((row) => Boolean(row[field]));
}
