import { PermissionFlagsBits, type Client, type GuildMember, type PartialGuildMember } from "discord.js";
import type { ManagedNickname, NicknameRule } from "@prisma/client";
import { db } from "../../lib/db";
import { getNicknameRules, isModuleEnabled } from "./config";
import { withRetry, writeLog } from "./logger";

const DISCORD_NICK_LIMIT = 32;
const updates = new Map<string, Promise<string>>();

export function stripPrefixes(name: string, prefixes: string[]): string {
  let result = name.trim();
  const known = prefixes.map((prefix) => prefix.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  for (;;) {
    const prefix = known.find((entry) => result.toLowerCase().startsWith(entry.toLowerCase())
      && (entry.endsWith("]") || result.length === entry.length || /\s/.test(result[entry.length] ?? "")));
    if (!prefix) return result;
    result = result.slice(prefix.length).trim();
  }
}

function buildNickname(rule: NicknameRule, name: string) {
  const rendered = rule.format.replaceAll("{prefix}", () => rule.prefix).replaceAll("{name}", () => name)
    .replace(/\s+/g, " ").trim();
  const limit = Math.min(Math.max(rule.maxLength || DISCORD_NICK_LIMIT, 2), DISCORD_NICK_LIMIT);
  return rendered.slice(0, limit).replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

type NicknameInput = {
  current: string | null;
  username: string;
  displayName: string;
  roles: ReadonlySet<string>;
  state: ManagedNickname | null;
};

/** Un solo prefisso; il nickname originale resta lo stesso passando tra gradi. */
export function planNickname(input: NicknameInput, rules: readonly NicknameRule[]) {
  const prefixes = rules.flatMap((rule) => [rule.prefix, `[${rule.label}]`]);
  const rule = rules.find((entry) => input.roles.has(entry.roleId)
    && !entry.exceptionsRoleIds.some((id) => input.roles.has(id)));
  const original = input.state && input.current === input.state.appliedNickname
    ? input.state.originalNickname
    : input.current === null ? null : stripPrefixes(input.current, prefixes) || null;
  if (!rule) {
    if (!input.state?.restoreOnRemoval) return { rule, original, desired: input.current };
    return { rule, original, desired: original };
  }
  const base = (rule.nameSource === "USERNAME" ? input.username : original ?? input.displayName).trim() || input.username;
  return { rule, original, desired: buildNickname(rule, base) };
}

function managesNickname(member: GuildMember) {
  return Boolean(member.manageable && member.guild.members.me?.permissions.has(PermissionFlagsBits.ManageNicknames));
}

async function applyNickname(client: Client, previous: GuildMember) {
  const member = await previous.guild.members.fetch({ user: previous.id, force: true });
  if (member.user.bot) return "skipped";
  const [rules, state] = await Promise.all([
    getNicknameRules(),
    db.managedNickname.findUnique({ where: { discordId: member.id } }),
  ]);
  const originalDisplay = member.user.globalName ?? member.user.username;
  const current = member.nickname;
  const { rule, original, desired } = planNickname({
    current, username: member.user.username, displayName: originalDisplay,
    roles: new Set(member.roles.cache.keys()), state,
  }, rules);
  if (!rule && !state) return "skipped";
  if (desired !== current && !managesNickname(member)) return "blocked";

  const updatedState = rule && desired !== null ? {
    originalNickname: original, appliedNickname: desired, restoreOnRemoval: rule.restoreOnRemoval,
  } : null;
  try {
    if (desired !== current) {
      await withRetry(() => member.setNickname(desired, rule ? `Nickname: ${rule.label}` : "Rimozione prefisso ruolo"), {
        label: "setNickname",
      });
    }
    await db.$transaction(async (tx) => {
      if (updatedState) {
        await tx.managedNickname.upsert({
          where: { discordId: member.id }, update: updatedState,
          create: { discordId: member.id, ...updatedState },
        });
      } else {
        await tx.managedNickname.deleteMany({ where: { discordId: member.id } });
      }
      if (desired !== current) await tx.nicknameChange.create({
        data: { discordId: member.id, before: current, after: desired, ruleId: rule?.id },
      });
    });
    if (desired !== current) await writeLog(client, {
      type: "STAFF", module: "nicknames", action: rule ? "Nickname aggiornato" : "Nickname ripristinato",
      description: rule ? `Applicato il prefisso del ruolo ${rule.label}.` : "Ripristinato il nickname precedente.",
      targetId: member.id, targetTag: member.user.tag, meta: { before: current, after: desired }, notify: false,
    });
    return desired !== current ? "changed" : "unchanged";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.nicknameChange.create({
      data: { discordId: member.id, before: current, after: desired, ruleId: rule?.id, success: false, error: message },
    });
    return "failed";
  }
}

function syncMemberNickname(client: Client, member: GuildMember) {
  const key = `${member.guild.id}:${member.id}`;
  const task = (updates.get(key) ?? Promise.resolve("")).catch(() => "").then(() => applyNickname(client, member));
  updates.set(key, task);
  return task.finally(() => {
    if (updates.get(key) === task) updates.delete(key);
  });
}

export async function handleMemberUpdate(client: Client, oldMember: GuildMember | PartialGuildMember, newMember: GuildMember) {
  if (newMember.user.bot || newMember.guild.id !== process.env.DISCORD_GUILD_ID) return;
  const before = oldMember.roles?.cache;
  const after = newMember.roles.cache;
  if (before && before.size === after.size && [...after.keys()].every((id) => before.has(id))) return;
  if (!await isModuleEnabled("nicknames")) return;
  await syncMemberNickname(client, newMember);
}

export async function syncStaffNicknames(client: Client) {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId || !await isModuleEnabled("nicknames")) return "Automazione nickname non attiva.";
  const guild = await client.guilds.fetch(guildId);
  const rules = await getNicknameRules();
  const [staff, known] = await Promise.all([
    db.member.findMany({
      where: { leftAt: null, discordId: { not: null }, discordRoleIds: { hasSome: rules.map((rule) => rule.roleId) } },
      select: { discordId: true },
    }),
    db.managedNickname.findMany({ select: { discordId: true } }),
  ]);
  const ids = new Set([...staff, ...known].flatMap((item) => item.discordId ?? []));
  for (const role of rules) for (const id of guild.roles.cache.get(role.roleId)?.members.keys() ?? []) ids.add(id);
  const counts = { changed: 0, unchanged: 0, blocked: 0, failed: 0 };
  for (const id of ids) {
    const member = await guild.members.fetch(id).catch(() => null);
    if (!member) continue;
    const result = await syncMemberNickname(client, member);
    if (result !== "skipped") counts[result as keyof typeof counts]++;
  }
  return `Nickname staff: ${counts.changed} aggiornati, ${counts.unchanged} già allineati, ${counts.blocked} bloccati dalla gerarchia, ${counts.failed} errori.`;
}
