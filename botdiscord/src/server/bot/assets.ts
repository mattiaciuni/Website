import { ChannelType, type Client } from "discord.js";
import { db } from "../../lib/db";
import { writeLog } from "./logger";

const CHANNEL_TYPES: Record<number, string> = {
  [ChannelType.GuildText]: "Testuale",
  [ChannelType.GuildVoice]: "Vocale",
  [ChannelType.GuildCategory]: "Categoria",
  [ChannelType.GuildAnnouncement]: "Annunci",
  [ChannelType.GuildForum]: "Forum",
  [ChannelType.GuildStageVoice]: "Stage",
  [ChannelType.PublicThread]: "Thread",
  [ChannelType.PrivateThread]: "Thread privato",
};

/**
 * Sincronizza ruoli e canali reali del server nel database.
 * Il pannello legge solo lo snapshot: il token Discord resta nel processo bot.
 */
export async function syncDiscordAssets(client: Client): Promise<{ roles: number; channels: number }> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));

  const roles = await guild.roles.fetch();
  const roleIds: string[] = [];
  for (const role of roles.values()) {
    roleIds.push(role.id);
    await db.discordRoleSnapshot.upsert({
      where: { roleId: role.id },
      create: {
        roleId: role.id,
        name: role.name,
        color: role.color,
        position: role.position,
        memberCount: role.members.size,
        managed: role.managed,
      },
      update: {
        name: role.name,
        color: role.color,
        position: role.position,
        memberCount: role.members.size,
        managed: role.managed,
      },
    });
  }
  await db.discordRoleSnapshot.deleteMany({ where: { roleId: { notIn: roleIds } } });

  const channels = await guild.channels.fetch();
  const channelIds: string[] = [];
  for (const channel of channels.values()) {
    if (!channel) continue;
    channelIds.push(channel.id);
    const parent = channel.parentId ? channels.get(channel.parentId) ?? null : null;
    const data = {
      name: channel.name,
      type: CHANNEL_TYPES[channel.type] ?? `Tipo ${channel.type}`,
      parentId: channel.parentId ?? null,
      parentName: parent?.name ?? null,
      position: "position" in channel ? channel.position : 0,
    };
    await db.discordChannelSnapshot.upsert({
      where: { channelId: channel.id },
      create: { channelId: channel.id, ...data },
      update: data,
    });
  }
  await db.discordChannelSnapshot.deleteMany({ where: { channelId: { notIn: channelIds } } });

  return { roles: roleIds.length, channels: channelIds.length };
}

export async function syncDiscordAssetsSafe(client: Client): Promise<void> {
  try {
    const result = await syncDiscordAssets(client);
    console.log(`[bot] asset sincronizzati: ${result.roles} ruoli, ${result.channels} canali`);
  } catch (error) {
    await writeLog(client, {
      type: "SYSTEM",
      module: "configuration",
      action: "Sincronizzazione ruoli e canali fallita",
      description: error instanceof Error ? error.message : String(error),
    });
  }
}
