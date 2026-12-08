import { ChannelType, PermissionFlagsBits, type Client, type TextChannel } from "discord.js";
import type { LogType } from "@prisma/client";
import { db } from "../../lib/db";
import { writeLog } from "./logger";

type LogChannelDefinition = { type: LogType; name: string; description: string };

const DEFINITIONS: LogChannelDefinition[] = [
  { type: "TICKET", name: "log-ticket", description: "Riverside RP · log ticket (aperture, claim, chiusure, trascrizioni)" },
  { type: "STAFF", name: "log-staff", description: "Riverside RP · log staff (ruoli, nickname, configurazione, contatore)" },
  { type: "USER", name: "log-utenti", description: "Riverside RP · log utenti (ingressi, uscite, verifiche, accessi)" },
  { type: "SYSTEM", name: "log-sistema", description: "Riverside RP · log sistema (errori bot, API, automazioni)" },
  { type: "MODERATION", name: "log-moderazione", description: "Riverside RP · log moderazione (ban, kick, timeout, warn)" },
];

/**
 * Crea nella categoria configurata i canali di log mancanti e ne salva gli ID.
 * I canali sono privati: visibili solo al bot e a chi ha permessi amministrativi.
 */
export async function ensureLogChannels(
  client: Client,
): Promise<{ created: string[]; existing: string[]; categoryId: string }> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));

  const row = await db.discordGuild.findUnique({ where: { discordId: guildId } });
  const categoryId = row?.logCategoryId ?? process.env.LOG_CATEGORY_ID ?? null;
  if (!categoryId) throw new Error("Categoria log non configurata: impostala in Configurazione → Log Discord");

  const category = await guild.channels.fetch(categoryId).catch(() => null);
  if (!category || category.type !== ChannelType.GuildCategory) {
    throw new Error(`Categoria log ${categoryId} non trovata nel server`);
  }
  const botId = client.user?.id;
  if (!botId) throw new Error("Bot non connesso");

  const created: string[] = [];
  const existing: string[] = [];

  for (const definition of DEFINITIONS) {
    const saved = await db.logChannelConfig.findUnique({ where: { type: definition.type } });
    let channel = saved ? await guild.channels.fetch(saved.channelId).catch(() => null) : null;
    if (!channel) {
      channel =
        guild.channels.cache.find(
          (candidate) =>
            candidate.parentId === categoryId &&
            candidate.name === definition.name &&
            candidate.type === ChannelType.GuildText,
        ) ?? null;
    }

    if (!channel) {
      channel = await guild.channels.create({
        name: definition.name,
        type: ChannelType.GuildText,
        parent: categoryId,
        topic: definition.description,
        reason: "Canali di log automatici Riverside RP",
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          {
            id: botId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.EmbedLinks,
              PermissionFlagsBits.AttachFiles,
              PermissionFlagsBits.ReadMessageHistory,
            ],
          },
        ],
      });
      created.push(definition.name);
    } else {
      existing.push(definition.name);
    }

    await db.logChannelConfig.upsert({
      where: { type: definition.type },
      create: { type: definition.type, channelId: channel.id },
      update: { channelId: channel.id },
    });
  }

  const ticketChannel = await db.logChannelConfig.findUnique({ where: { type: "TICKET" } });
  const staffChannel = await db.logChannelConfig.findUnique({ where: { type: "STAFF" } });
  await db.discordGuild.update({
    where: { discordId: guildId },
    data: {
      logCategoryId: categoryId,
      logChannelId: ticketChannel?.channelId ?? staffChannel?.channelId ?? null,
    },
  });

  await writeLog(client, {
    type: "SYSTEM",
    module: "logging",
    action: "Canali di log verificati",
    description: `Categoria ${category.name}: ${created.length} canali creati, ${existing.length} già presenti.`,
    notify: false,
    meta: { created, existing, categoryId },
  });

  return { created, existing, categoryId };
}

export async function ensureLogChannelsSafe(client: Client): Promise<void> {
  try {
    const result = await ensureLogChannels(client);
    console.log(`[bot] canali di log: ${result.created.length} creati, ${result.existing.length} presenti`);
  } catch (error) {
    console.warn(`[bot] canali di log non verificati: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function logChannelMap(): Promise<Record<string, string>> {
  const rows = await db.logChannelConfig.findMany();
  return Object.fromEntries(rows.map((row) => [row.type, row.channelId]));
}

/** Canale testuale di un tipo di log, con fallback sul canale generale. */
export async function resolveLogChannelId(type: string, fallback?: string | null): Promise<string | null> {
  const row = await db.logChannelConfig.findFirst({ where: { type: type as LogType } });
  if (row) {
    const channel = row.channelId;
    return channel || fallback || null;
  }
  return fallback ?? null;
}

export function isTextChannel(channel: unknown): channel is TextChannel {
  return Boolean(channel && typeof channel === "object" && "send" in channel);
}
