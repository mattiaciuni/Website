import "dotenv/config";
import { PrismaClient, type LogType } from "@prisma/client";

/**
 * Crea via REST API i canali di log nella categoria configurata e ne salva gli ID.
 * Stessa struttura di src/server/bot/log-setup.ts (che li crea dal gateway all'avvio).
 */
const db = new PrismaClient();

const api = "https://discord.com/api/v10";
const token = process.env.DISCORD_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
if (!token || !guildId) throw new Error("DISCORD_TOKEN o DISCORD_GUILD_ID mancanti");

const HEADERS = { Authorization: `Bot ${token}`, "Content-Type": "application/json" };

const DEFINITIONS: { type: LogType; name: string; topic: string }[] = [
  { type: "TICKET", name: "log-ticket", topic: "Riverside RP · log ticket (aperture, claim, chiusure, trascrizioni)" },
  { type: "STAFF", name: "log-staff", topic: "Riverside RP · log staff (ruoli, nickname, configurazione, contatore)" },
  { type: "USER", name: "log-utenti", topic: "Riverside RP · log utenti (ingressi, uscite, verifiche, accessi)" },
  { type: "SYSTEM", name: "log-sistema", topic: "Riverside RP · log sistema (errori bot, API, automazioni)" },
  { type: "MODERATION", name: "log-moderazione", topic: "Riverside RP · log moderazione (ban, kick, timeout, warn)" },
];

// @everyone: nega ViewChannel (1024). Bot: ViewChannel + SendMessages + EmbedLinks + AttachFiles + ReadMessageHistory.
const DENY_EVERYONE = String(1024n);
const ALLOW_BOT = String(1024n + 2048n + 16384n + 32768n + 65536n);

type Channel = { id: string; name: string; type: number; parent_id?: string | null };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${api}${path}`, { headers: HEADERS, ...init });
  if (!response.ok) throw new Error(`${path} → HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
  return response.status === 204 ? ({} as T) : ((await response.json()) as T);
}

async function main(): Promise<void> {
  const categoryId = process.env.LOG_CATEGORY_ID;
  if (!categoryId) throw new Error("LOG_CATEGORY_ID mancante");

  const me = await request<{ id: string }>("/users/@me");
  const channels = await request<Channel[]>(`/guilds/${guildId}/channels`);
  const existingInCategory = channels.filter((channel) => channel.parent_id === categoryId);

  let created = 0;
  for (const definition of DEFINITIONS) {
    const saved = await db.logChannelConfig.findUnique({ where: { type: definition.type } });
    let channelId = saved?.channelId ?? null;
    const current = channelId ? channels.find((channel) => channel.id === channelId) : undefined;
    const inCategory = existingInCategory.find((channel) => channel.name === definition.name);

    if (!current && !inCategory) {
      const channel = await request<Channel>(`/guilds/${guildId}/channels`, {
        method: "POST",
        body: JSON.stringify({
          name: definition.name,
          type: 0,
          parent_id: categoryId,
          topic: definition.topic,
          permission_overwrites: [
            { id: guildId, type: 0, deny: DENY_EVERYONE, allow: "0" },
            { id: me.id, type: 1, deny: "0", allow: ALLOW_BOT },
          ],
        }),
      });
      channelId = channel.id;
      created += 1;
      console.log(`creato ${definition.name} (${channel.id})`);
    } else {
      channelId = current?.id ?? inCategory!.id;
      console.log(`presente ${definition.name} (${channelId})`);
    }

    await db.logChannelConfig.upsert({
      where: { type: definition.type },
      create: { type: definition.type, channelId },
      update: { channelId },
    });
  }

  const ticket = await db.logChannelConfig.findUnique({ where: { type: "TICKET" } });
  await db.discordGuild.update({
    where: { discordId: guildId },
    data: { logCategoryId: categoryId, logChannelId: ticket?.channelId ?? null },
  });

  const finalChannels = await request<Channel[]>(`/guilds/${guildId}/channels`);
  const inCategory = finalChannels.filter((channel) => channel.parent_id === categoryId);
  console.log(`categoria log: ${inCategory.length} canali (${created} creati ora)`);
}

main()
  .catch((error) => {
    console.error("creazione canali log fallita:", error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
