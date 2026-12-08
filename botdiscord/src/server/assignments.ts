import type { AssignmentSource } from "@prisma/client";
import { db } from "@/lib/db";
import { hasPermission } from "@/lib/permissions";
import type { SessionUser } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";

/**
 * Assegna un ruolo gestionale a un utente del gestionale.
 * - verifica che chi assegna possieda già i permessi del ruolo (anti-escalation);
 * - aggiorna il database;
 * - accoda al bot l'assegnazione del ruolo Discord collegato (se presente);
 * - registra l'operazione nei log.
 */
export async function assignRoleToMember(input: {
  memberId: string;
  roleId: string;
  actor: SessionUser;
  source?: AssignmentSource;
}): Promise<{ already: boolean }> {
  const { memberId, roleId, actor, source = "SITE" } = input;
  const [member, role] = await Promise.all([
    db.member.findUnique({ where: { id: memberId } }),
    db.managementRole.findUnique({ where: { id: roleId } }),
  ]);
  if (!member) throw new Error("Utente non trovato.");
  if (!role) throw new Error("Ruolo gestionale non trovato.");
  if (!role.active) throw new Error("Il ruolo è disattivato.");

  const unauthorized = role.sitePermissions.filter((permission) => !hasPermission(actor.permissions, permission));
  if (unauthorized.length > 0) {
    throw new Error(
      `Non puoi assegnare un ruolo con permessi che non possiedi: ${unauthorized.slice(0, 4).join(", ")}.`,
    );
  }

  const existing = await db.managementAssignment.findUnique({
    where: { memberId_roleId: { memberId, roleId } },
  });
  if (existing?.active) return { already: true };

  await db.managementAssignment.upsert({
    where: { memberId_roleId: { memberId, roleId } },
    create: {
      memberId,
      roleId,
      source,
      active: true,
      assignedById: actor.id,
      assignedByTag: `${actor.displayName} (${actor.email})`,
    },
    update: {
      active: true,
      source,
      assignedById: actor.id,
      assignedByTag: `${actor.displayName} (${actor.email})`,
      revokedAt: null,
      revokedByTag: null,
    },
  });

  await panelLog({
    type: "STAFF",
    module: "roles",
    action: "Ruolo gestionale assegnato",
    description: `Ruolo "${role.name}" assegnato a ${member.icFirstName ?? member.discordUsername ?? member.id}.`,
    actor,
    targetId: member.discordId ?? member.id,
    targetTag: member.discordUsername ?? member.id,
    meta: { memberId, roleId, role: role.name, discordRoleId: role.discordRoleId, after: role.name },
  });

  if (role.discordRoleId && member.discordId) {
    await enqueueBotCommand(
      "ASSIGN_DISCORD_ROLE",
      { discordId: member.discordId, roleId: role.discordRoleId, memberId, managementRoleId: role.id },
      actor,
    );
  }

  return { already: false };
}

/** Revoca un ruolo gestionale senza toccare il ruolo Discord se non previsto. */
export async function revokeRoleFromMember(input: {
  memberId: string;
  roleId: string;
  actor: SessionUser;
  removeDiscordRole?: boolean;
}): Promise<void> {
  const { memberId, roleId, actor, removeDiscordRole = true } = input;
  const [member, role, assignment] = await Promise.all([
    db.member.findUnique({ where: { id: memberId } }),
    db.managementRole.findUnique({ where: { id: roleId } }),
    db.managementAssignment.findUnique({ where: { memberId_roleId: { memberId, roleId } } }),
  ]);
  if (!member || !role) throw new Error("Utente o ruolo non trovato.");
  if (!assignment?.active) throw new Error("Questo ruolo non è assegnato all'utente.");

  const unauthorized = role.sitePermissions.filter((permission) => !hasPermission(actor.permissions, permission));
  if (unauthorized.length > 0) {
    throw new Error("Non puoi revocare un ruolo con permessi che non possiedi.");
  }

  await db.managementAssignment.update({
    where: { id: assignment.id },
    data: {
      active: false,
      revokedAt: new Date(),
      revokedByTag: `${actor.displayName} (${actor.email})`,
    },
  });

  await panelLog({
    type: "STAFF",
    module: "roles",
    action: "Ruolo gestionale revocato",
    description: `Ruolo "${role.name}" revocato a ${member.icFirstName ?? member.discordUsername ?? member.id}.`,
    actor,
    targetId: member.discordId ?? member.id,
    targetTag: member.discordUsername ?? member.id,
    meta: { memberId, roleId, role: role.name, before: role.name },
  });

  if (removeDiscordRole && role.discordRoleId && member.discordId) {
    await enqueueBotCommand(
      "REMOVE_DISCORD_ROLE",
      { discordId: member.discordId, roleId: role.discordRoleId, memberId, managementRoleId: role.id },
      actor,
    );
  }
}
