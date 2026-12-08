import type { Client, GuildMember } from "discord.js";
import { db } from "../../lib/db";

/** Anagrafica unica: crea o aggiorna il profilo collegato all'utente Discord. */
export async function upsertMemberFromDiscord(member: GuildMember): Promise<string> {
  const data = {
    discordId: member.id,
    discordUsername: member.user.tag,
    discordAvatar: member.user.displayAvatarURL({ size: 256, extension: "png" }),
    lastSeenAt: new Date(),
  };

  const existing = await db.member.upsert({
    where: { discordId: member.id },
    create: data,
    update: data,
  });

  if (!existing.panelUserId) {
    const panelUser = await db.panelUser.findFirst({ where: { discordId: member.id } });
    if (panelUser) {
      await db.member.update({ where: { id: existing.id }, data: { panelUserId: panelUser.id } }).catch(() => null);
    }
  }

  return existing.id;
}

/** Sincronizza tutti i membri del server nell'anagrafica centrale. */
export async function syncGuildMembers(client: Client): Promise<{ created: number; total: number }> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const members = await guild.members.fetch();
  let created = 0;

  for (const member of members.values()) {
    if (member.user.bot) continue;
    const existed = await db.member.findUnique({ where: { discordId: member.id } });
    if (!existed) created += 1;
    await upsertMemberFromDiscord(member);
  }

  return { created, total: members.size };
}
