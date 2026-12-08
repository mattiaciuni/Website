import { AuditLogEvent, PermissionFlagsBits, type Client, type GuildMember } from "discord.js";
import { db } from "../../lib/db";
import { isModuleEnabled } from "./config";
import { writeLog } from "./logger";
import { runAutomations } from "./automations";
import { upsertMemberFromDiscord } from "./members";
import { guardVerificationRoles } from "./verification";

export const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID ?? "1579487312004259894";

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * True se l'ultima modifica dei ruoli del membro è stata eseguita da un membro
 * con il ruolo Staff di Riverside (o da un amministratore). In quel caso le
 * assegnazioni manuali sono legittime e i guard non devono annullarle.
 * L'audit log può arrivare in ritardo: si ritenta per qualche secondo.
 */
export async function isStaffRoleChange(member: GuildMember): Promise<boolean> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const audits = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 8 });
      const entry = audits.entries.find(
        (item) => item.target?.id === member.id && item.createdTimestamp > Date.now() - 25_000,
      );
      const executorId = entry?.executorId;
      if (executorId) {
        const executor =
          member.guild.members.cache.get(executorId) ??
          (await member.guild.members.fetch(executorId).catch(() => null));
        if (executor) {
          return (
            executor.roles.cache.has(STAFF_ROLE_ID) ||
            executor.permissions.has(PermissionFlagsBits.Administrator)
          );
        }
      }
    } catch {
      // Audit log non disponibile: si continua a considerare l'azione non fidata.
    }
    if (attempt < 3) await sleep(700);
  }
  return false;
}

async function resolveExecutor(member: GuildMember, added: string[], removed: string[]): Promise<string> {
  try {
    const audits = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 10 });
    const entry = audits.entries.find(
      (item) =>
        item.target?.id === member.id &&
        item.createdTimestamp > Date.now() - 15_000 &&
        (item.changes.length > 0 || added.length + removed.length > 0),
    );
    return entry?.executor?.tag ?? "Sistema";
  } catch {
    return "Sistema";
  }
}

/**
 * Sincronizzazione Discord → sito: se il ruolo è collegato a un ruolo gestionale,
 * aggiorna le assegnazioni del profilo centrale e lancia le automazioni.
 * Le assegnazioni dal pannello sono idempotenti, quindi non si creano cicli.
 */
async function syncManagementAssignments(
  client: Client,
  member: GuildMember,
  added: string[],
  removed: string[],
): Promise<void> {
  if (added.length === 0 && removed.length === 0) return;
  const memberId = await upsertMemberFromDiscord(member);

  for (const roleId of added) {
    const managementRole = await db.managementRole.findUnique({ where: { discordRoleId: roleId } });
    if (!managementRole) continue;
    await db.managementAssignment.upsert({
      where: { memberId_roleId: { memberId, roleId: managementRole.id } },
      create: { memberId, roleId: managementRole.id, source: "DISCORD", active: true, assignedByTag: "Discord" },
      update: { active: true, source: "DISCORD", revokedAt: null, revokedByTag: null },
    });
    await writeLog(client, {
      type: "STAFF",
      module: "roles",
      action: "Ruolo gestionale sincronizzato da Discord",
      description: `Assegnato "${managementRole.name}" a ${member.user.tag} in base al ruolo Discord.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { memberId, roleId: managementRole.id, discordRoleId: roleId },
    });
    await runAutomations(client, "ROLE_ASSIGNED", {
      discordId: member.id,
      memberId,
      values: { roleId, roleName: managementRole.name },
    });
  }

  for (const roleId of removed) {
    const managementRole = await db.managementRole.findUnique({ where: { discordRoleId: roleId } });
    if (!managementRole) continue;
    await db.managementAssignment.updateMany({
      where: { memberId, roleId: managementRole.id, active: true },
      data: { active: false, revokedAt: new Date(), revokedByTag: "Discord" },
    });
    await writeLog(client, {
      type: "STAFF",
      module: "roles",
      action: "Ruolo gestionale rimosso da Discord",
      description: `Rimosso "${managementRole.name}" a ${member.user.tag} in base al ruolo Discord.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { memberId, roleId: managementRole.id, discordRoleId: roleId },
    });
    await runAutomations(client, "ROLE_REMOVED", {
      discordId: member.id,
      memberId,
      values: { roleId, roleName: managementRole.name },
    });
  }
}

/** Registra nel log staff ogni assegnazione o rimozione di ruolo. */
export async function logRoleChanges(
  client: Client,
  member: GuildMember,
  added: string[],
  removed: string[],
  trusted = false,
): Promise<void> {
  if (member.user.bot) return;
  await guardVerificationRoles(client, member, added, trusted);
  await syncManagementAssignments(client, member, added, removed);
  await db.member
    .updateMany({
      where: { discordId: member.id },
      data: { discordRoleIds: [...member.roles.cache.keys()].filter((roleId) => roleId !== member.guild.id) },
    })
    .catch(() => null);

  if (!(await isModuleEnabled("roles"))) return;
  const executor = await resolveExecutor(member, added, removed);

  for (const roleId of added.slice(0, 10)) {
    await writeLog(client, {
      type: "STAFF",
      module: "roles",
      action: "Ruolo assegnato",
      description: `${executor} ha assegnato il ruolo <@&${roleId}> a ${member.user.tag}.`,
      actorTag: executor,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId },
    });
  }
  for (const roleId of removed.slice(0, 10)) {
    await writeLog(client, {
      type: "STAFF",
      module: "roles",
      action: "Ruolo rimosso",
      description: `${executor} ha rimosso il ruolo <@&${roleId}> a ${member.user.tag}.`,
      actorTag: executor,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId },
    });
  }
}
