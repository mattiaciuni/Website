import type { SessionUser } from "../lib/auth";
import { resolveHubActor } from "./hub-access";

/** I permessi operativi web e Discord partono dalla stessa appartenenza aggiornata. */
export async function resolveWebHubActor(user: SessionUser) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const token = process.env.DISCORD_TOKEN;
  if (!guildId || !token || !user.discordId || !/^\d{17,20}$/.test(user.discordId)) return null;
  try {
    const response = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${user.discordId}`, {
      headers: { Authorization: `Bot ${token}` }, cache: "no-store", signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return null;
    const member: { roles?: unknown } = await response.json();
    if (!Array.isArray(member.roles) || !member.roles.every((role) => typeof role === "string")) return null;
    return await resolveHubActor(user.discordId, member.roles);
  } catch {
    return null;
  }
}
