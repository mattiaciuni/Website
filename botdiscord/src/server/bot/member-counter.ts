import type { Client, TextChannel } from "discord.js";
import { db } from "../../lib/db";
import { getGuild } from "./config";
import { writeLog, withRetry } from "./logger";

/** Rate limit Discord per la rinomina canale: minimo 5 minuti fra due rename. */
const MIN_RENAME_INTERVAL_MS = 5 * 60 * 1000;
let lastRenameAt = 0;

export function formatCounterName(format: string, count: number): string {
  return format
    .replaceAll("{count}", count.toLocaleString("it-IT"))
    .replaceAll("{members}", count.toLocaleString("it-IT"))
    .slice(0, 100);
}

/**
 * Aggiorna il nome del canale contatore con il numero reale di membri.
 * Il conteggio è quello restituito da Discord (guild.memberCount) e include
 * gli eventuali bot presenti nel server.
 */
export async function updateMemberCounter(client: Client, force = false): Promise<string | null> {
  const config = await db.memberCounterConfig.findUnique({ where: { id: "main" } });
  if (!config || !config.enabled) return null;
  if (!config.channelId) return null;

  try {
    const guildRow = await getGuild();
    const guildId = process.env.DISCORD_GUILD_ID;
    const guild = guildId ? client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId).catch(() => null)) : null;
    if (!guild) throw new Error("Server Discord non disponibile");

    const count = guild.memberCount;
    const desired = formatCounterName(config.format, count);
    const channel = await client.channels.fetch(config.channelId).catch(() => null);
    if (!channel || !("setName" in channel)) throw new Error("Canale contatore non trovato o non rinominabile");

    const textChannel = channel as TextChannel;
    const now = new Date();

    if (textChannel.name === desired) {
      // Nessuna modifica inutile: si aggiorna solo il dato registrato.
      await db.memberCounterConfig.update({
        where: { id: "main" },
        data: { lastValue: count, lastName: desired, lastUpdatedAt: now, lastError: null },
      });
      return null;
    }

    if (!force && Date.now() - lastRenameAt < MIN_RENAME_INTERVAL_MS) {
      return null;
    }

    await withRetry(() => textChannel.setName(desired, "Contatore membri Riverside RP"), {
      label: "rinomina contatore",
      attempts: 2,
    });
    lastRenameAt = Date.now();

    await db.memberCounterConfig.update({
      where: { id: "main" },
      data: { lastValue: count, lastName: desired, lastUpdatedAt: now, lastError: null },
    });

    await writeLog(client, {
      type: "STAFF",
      module: "counter",
      action: "Contatore membri aggiornato",
      description: `Canale ${textChannel.name} → "${desired}" (${count} membri, bot inclusi nel conteggio Discord).`,
      meta: { channelId: textChannel.id, previous: textChannel.name, next: desired, count, guild: guildRow?.name ?? guild.name },
    });
    return desired;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.memberCounterConfig
      .update({ where: { id: "main" }, data: { lastError: message } })
      .catch(() => null);
    await writeLog(client, {
      type: "SYSTEM",
      module: "counter",
      action: "Aggiornamento contatore fallito",
      description: message,
    });
    return null;
  }
}

/** Intervallo di aggiornamento in secondi (minimo 300 per rispettare i rate limit). */
export async function counterIntervalSeconds(): Promise<number> {
  const config = await db.memberCounterConfig.findUnique({ where: { id: "main" } });
  return Math.max(config?.intervalSeconds ?? 600, 300);
}
