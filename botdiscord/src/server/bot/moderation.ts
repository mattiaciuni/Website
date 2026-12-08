import {
  PermissionFlagsBits,
  type Client,
  type Guild,
  type GuildMember,
  type PartialGuildMember,
  type User,
} from "discord.js";
import { AuditLogEvent } from "discord.js";
import { db } from "../../lib/db";
import { isModuleEnabled } from "./config";
import { writeLog } from "./logger";

async function nextCaseNumber(): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key: "moderation" },
    create: { key: "moderation", value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

export type ModerationInput = {
  action: "BAN" | "UNBAN" | "KICK" | "TIMEOUT" | "WARN" | "WARN_REMOVE" | "NOTE";
  discordId: string;
  discordTag: string;
  moderatorId: string;
  moderatorTag: string;
  reason: string;
  durationSeconds?: number | null;
  active?: boolean;
};

export async function createModerationCase(
  client: Client,
  input: ModerationInput,
): Promise<{ caseNumber: number; id: string }> {
  const caseNumber = await nextCaseNumber();
  const record = await db.moderationCase.create({
    data: {
      caseNumber,
      action: input.action,
      discordId: input.discordId,
      discordTag: input.discordTag,
      moderatorId: input.moderatorId,
      moderatorTag: input.moderatorTag,
      reason: input.reason,
      durationSeconds: input.durationSeconds ?? null,
      active: input.active ?? true,
    },
  });
  await writeLog(client, {
    type: "MODERATION",
    module: "moderation",
    action: `${input.action} · caso #${caseNumber}`,
    description: `${input.moderatorTag} → ${input.discordTag}: ${input.reason}`,
    actorId: input.moderatorId,
    actorTag: input.moderatorTag,
    targetId: input.discordId,
    targetTag: input.discordTag,
    meta: { caseNumber, action: input.action, durationSeconds: input.durationSeconds ?? null },
  });
  return { caseNumber, id: record.id };
}

export async function handleBanAdd(client: Client, guild: Guild, user: User): Promise<void> {
  if (!(await isModuleEnabled("moderation"))) return;
  let moderator: { id: string; tag: string } = { id: "sistema", tag: "Sistema" };
  let reason = "Nessun motivo specificato";
  try {
    const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 5 });
    const entry = audits.entries.find((item) => item.target?.id === user.id);
    if (entry) {
      moderator = { id: entry.executor?.id ?? "sistema", tag: entry.executor?.tag ?? "Sistema" };
      reason = entry.reason ?? reason;
    }
  } catch {
    // audit log non accessibile: si registra comunque il ban
  }
  await createModerationCase(client, {
    action: "BAN",
    discordId: user.id,
    discordTag: user.tag,
    moderatorId: moderator.id,
    moderatorTag: moderator.tag,
    reason,
  });
}

export async function handleBanRemove(client: Client, guild: Guild, user: User): Promise<void> {
  if (!(await isModuleEnabled("moderation"))) return;
  let moderator: { id: string; tag: string } = { id: "sistema", tag: "Sistema" };
  try {
    const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanRemove, limit: 5 });
    const entry = audits.entries.find((item) => item.target?.id === user.id);
    if (entry) moderator = { id: entry.executor?.id ?? "sistema", tag: entry.executor?.tag ?? "Sistema" };
  } catch {
    // ignore
  }
  await createModerationCase(client, {
    action: "UNBAN",
    discordId: user.id,
    discordTag: user.tag,
    moderatorId: moderator.id,
    moderatorTag: moderator.tag,
    reason: "Ban rimosso",
    active: false,
  });
}

/** Rileva kick ed uscite tramite audit log. */
export async function handleMemberRemoveModeration(
  client: Client,
  guild: Guild,
  member: GuildMember | PartialGuildMember,
): Promise<void> {
  if (!(await isModuleEnabled("moderation"))) return;
  const tag = member.user?.tag ?? member.id;
  try {
    const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 5 });
    const entry = audits.entries.find((item) => item.target?.id === member.id);
    if (entry && entry.createdTimestamp > Date.now() - 15_000) {
      await createModerationCase(client, {
        action: "KICK",
        discordId: member.id,
        discordTag: tag,
        moderatorId: entry.executor?.id ?? "sistema",
        moderatorTag: entry.executor?.tag ?? "Sistema",
        reason: entry.reason ?? "Nessun motivo specificato",
      });
    }
  } catch {
    // audit log non disponibile
  }
}

/** Rileva timeout assegnati o rimossi. */
export async function handleTimeoutChange(
  client: Client,
  oldMember: GuildMember | PartialGuildMember,
  newMember: GuildMember,
): Promise<void> {
  if (!(await isModuleEnabled("moderation"))) return;
  const before = oldMember.communicationDisabledUntilTimestamp ?? null;
  const after = newMember.communicationDisabledUntilTimestamp ?? null;
  if (before === after) return;
  if (after) {
    let moderator: { id: string; tag: string } = { id: "sistema", tag: "Sistema" };
    let reason = "Nessun motivo specificato";
    try {
      const audits = await newMember.guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 10 });
      const entry = audits.entries.find(
        (item) => item.target?.id === newMember.id && item.changes.some((change) => change.key === "communication_disabled_until"),
      );
      if (entry) {
        moderator = { id: entry.executor?.id ?? "sistema", tag: entry.executor?.tag ?? "Sistema" };
        reason = entry.reason ?? reason;
      }
    } catch {
      // ignore
    }
    await createModerationCase(client, {
      action: "TIMEOUT",
      discordId: newMember.id,
      discordTag: newMember.user.tag,
      moderatorId: moderator.id,
      moderatorTag: moderator.tag,
      reason,
      durationSeconds: Math.max(Math.round((after - Date.now()) / 1000), 0),
    });
    return;
  }
  await writeLog(client, {
    type: "MODERATION",
    module: "moderation",
    action: "Timeout rimosso",
    description: `Il timeout di ${newMember.user.tag} è terminato o è stato revocato.`,
    targetId: newMember.id,
    targetTag: newMember.user.tag,
  });
}

export async function canModerate(member: GuildMember): Promise<boolean> {
  return member.permissions.has(PermissionFlagsBits.ModerateMembers);
}
