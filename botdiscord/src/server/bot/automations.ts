import type { Client, GuildMember } from "discord.js";
import { db } from "../../lib/db";
import { writeLog } from "./logger";

export const AUTOMATION_TRIGGERS = [
  { key: "MEMBER_JOIN", label: "Un utente entra nel server" },
  { key: "MEMBER_VERIFIED", label: "Un utente viene verificato" },
  { key: "ROLE_ASSIGNED", label: "Un utente riceve un ruolo" },
  { key: "ROLE_REMOVED", label: "Un utente perde un ruolo" },
  { key: "WHITELIST_APPROVED", label: "Una whitelist viene approvata" },
  { key: "APPLICATION_APPROVED", label: "Una candidatura viene approvata" },
  { key: "TICKET_OPENED", label: "Un ticket viene aperto" },
  { key: "TICKET_CLOSED", label: "Un ticket viene chiuso" },
  { key: "APPOINTMENT_CONFIRMED", label: "Un appuntamento viene confermato" },
] as const;

export const AUTOMATION_ACTIONS = [
  { key: "ASSIGN_ROLE", label: "Assegna ruolo Discord", fields: ["roleId"] },
  { key: "REMOVE_ROLE", label: "Rimuovi ruolo Discord", fields: ["roleId"] },
  { key: "NICKNAME", label: "Modifica nickname", fields: ["format"] },
  { key: "SEND_MESSAGE", label: "Invia messaggio Discord", fields: ["channelId", "content"] },
  { key: "UPDATE_PROFILE", label: "Aggiorna profilo", fields: ["field", "value"] },
  { key: "APPLICATION_STATUS", label: "Aggiorna stato candidatura", fields: ["status"] },
  { key: "NOTIFY", label: "Invia notifica all'utente", fields: ["content"] },
  { key: "LOG", label: "Registra log", fields: ["message"] },
] as const;

export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number]["key"];

export type AutomationAction = { type: string; roleId?: string; format?: string; channelId?: string; content?: string; field?: string; value?: string; status?: string; message?: string };

export type AutomationContext = {
  discordId?: string;
  memberId?: string;
  actorTag?: string;
  values?: Record<string, string | number | undefined>;
};

function matchesConditions(conditions: Record<string, unknown> | null, context: AutomationContext): boolean {
  if (!conditions) return true;
  const values = context.values ?? {};
  return Object.entries(conditions).every(([key, expected]) => {
    if (expected === undefined || expected === null || expected === "") return true;
    return String(values[key] ?? "") === String(expected);
  });
}

async function resolveMember(client: Client, context: AutomationContext): Promise<GuildMember | null> {
  const guildId = process.env.DISCORD_GUILD_ID;
  const discordId = context.discordId;
  if (!guildId || !discordId) return null;
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null));
  if (!guild) return null;
  return guild.members.fetch(discordId).catch(() => null);
}

/** Esegue le automazioni attive per un evento. Errori isolati per singola azione. */
export async function runAutomations(client: Client, trigger: AutomationTrigger, context: AutomationContext): Promise<void> {
  const automations = await db.automation.findMany({ where: { trigger, enabled: true } });
  if (automations.length === 0) return;

  for (const automation of automations) {
    if (!matchesConditions((automation.conditions as Record<string, unknown> | null) ?? null, context)) continue;
    const actions = (automation.actions as AutomationAction[] | null) ?? [];
    const member = await resolveMember(client, context);
    let executed = 0;
    let failed = 0;

    for (const action of actions) {
      try {
        switch (action.type) {
          case "ASSIGN_ROLE": {
            if (member && action.roleId) await member.roles.add(action.roleId, `Automazione: ${automation.name}`);
            break;
          }
          case "REMOVE_ROLE": {
            if (member && action.roleId) await member.roles.remove(action.roleId, `Automazione: ${automation.name}`);
            break;
          }
          case "NICKNAME": {
            if (member) {
              const nickname = (action.format ?? "{name}").replaceAll("{name}", member.user.username);
              await member.setNickname(nickname.slice(0, 32), `Automazione: ${automation.name}`);
            }
            break;
          }
          case "SEND_MESSAGE": {
            if (action.channelId) {
              const channel = await client.channels.fetch(action.channelId).catch(() => null);
              if (channel?.isTextBased() && !channel.isDMBased()) {
                const content = (action.content ?? "").replaceAll("{user}", context.discordId ? `<@${context.discordId}>` : "");
                await channel.send({ content: content.slice(0, 1900), allowedMentions: { parse: ["users"] } });
              }
            }
            break;
          }
          case "UPDATE_PROFILE": {
            if (context.memberId && action.field && action.value) {
              const data: Record<string, string> = {};
              if (["NONE", "PENDING", "APPROVED", "REJECTED"].includes(action.value) && action.field === "whitelistStatus") {
                data.whitelistStatus = action.value;
              } else if (action.field === "verificationStatus" && ["NONE", "VERIFIED"].includes(action.value)) {
                data.verificationStatus = action.value;
              }
              if (Object.keys(data).length > 0) {
                await db.member.update({ where: { id: context.memberId }, data: data as never });
              }
            }
            break;
          }
          case "APPLICATION_STATUS": {
            const applicationId = context.values?.applicationId;
            if (applicationId && action.status) {
              await db.application.update({
                where: { id: String(applicationId) },
                data: { status: action.status as never, reviewedAt: new Date() },
              }).catch(() => null);
            }
            break;
          }
          case "NOTIFY": {
            if (member) {
              await member
                .send({ content: (action.content ?? "Notifica da Riverside RP").slice(0, 1900) })
                .catch(() => null);
            }
            break;
          }
          case "LOG": {
            await writeLog(client, {
              type: "STAFF",
              module: "automations",
              action: `Automazione: ${automation.name}`,
              description: (action.message ?? automation.name).slice(0, 4000),
              targetId: context.discordId ?? null,
              targetTag: member?.user.tag ?? null,
              meta: { automationId: automation.id, trigger },
            });
            break;
          }
          default:
            break;
        }
        executed += 1;
      } catch (error) {
        failed += 1;
        await writeLog(client, {
          type: "SYSTEM",
          module: "automations",
          action: "Azione automazione fallita",
          description: `${automation.name} · ${action.type}: ${error instanceof Error ? error.message : String(error)}`,
          meta: { automationId: automation.id, action },
        });
      }
    }

    await db.automation.update({
      where: { id: automation.id },
      data: { runCount: { increment: 1 }, lastRunAt: new Date() },
    });

    await writeLog(client, {
      type: "STAFF",
      module: "automations",
      action: "Automazione eseguita",
      description: `"${automation.name}" · ${executed} azioni eseguite, ${failed} fallite (${trigger}).`,
      targetId: context.discordId ?? null,
      meta: { automationId: automation.id, executed, failed },
    });
  }
}
