import { randomUUID } from "node:crypto";
import type { Client, TextChannel } from "discord.js";
import { db } from "../../lib/db";
import { json } from "../../lib/json";
import { brandName } from "./config";

export type LogType = "TICKET" | "STAFF" | "USER" | "SYSTEM" | "MODERATION";

export type LogInput = {
  type: LogType;
  module: string;
  action: string;
  description: string;
  actorId?: string | null;
  actorTag?: string | null;
  targetId?: string | null;
  targetTag?: string | null;
  meta?: Record<string, unknown>;
  /** Invia l'evento anche nel canale di log configurato. */
  notify?: boolean;
  /** Origine dell'evento: DISCORD (predefinita), BOT o SITE. */
  source?: string;
  outcome?: "OK" | "ERROR";
};

const TYPE_COLORS: Record<LogType, number> = {
  TICKET: 0x4d7cf0,
  STAFF: 0x8a8f98,
  USER: 0x3fa46a,
  SYSTEM: 0xb4453c,
  MODERATION: 0xb4453c,
};

/** Scrive il log su database e, se richiesto, nel canale Discord configurato. */
export async function writeLog(client: Client | null, input: LogInput): Promise<void> {
  const description = input.description.slice(0, 4000);
  try {
    await db.logEntry.create({
      data: {
        eventId: randomUUID(),
        type: input.type,
        module: input.module,
        action: input.action,
        description,
        actorId: input.actorId ?? null,
        actorTag: input.actorTag ?? null,
        targetId: input.targetId ?? null,
        targetTag: input.targetTag ?? null,
        meta: json(input.meta ?? {}),
        source: input.source ?? "DISCORD",
        outcome: input.outcome ?? "OK",
      },
    });
  } catch (error) {
    console.error("[log] scrittura su database fallita", error);
    return;
  }

  if (!client || input.notify === false) return;
  try {
    const guildId = process.env.DISCORD_GUILD_ID;
    if (!guildId) return;
    const guild = await db.discordGuild.findUnique({ where: { discordId: guildId } });
    // Instradamento sul canale dedicato al tipo di log, con fallback sul canale generale.
    const routed = await db.logChannelConfig.findFirst({ where: { type: input.type } });
    const channelId =
      routed?.channelId ??
      (input.type === "MODERATION" ? guild?.modLogChannelId ?? guild?.logChannelId : guild?.logChannelId);
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return;
    await (channel as TextChannel).send({
      embeds: [
        {
          color: TYPE_COLORS[input.type],
          author: { name: `${brandName()} • ${input.type}` },
          title: `${input.module} — ${input.action}`,
          description: description.slice(0, 2000),
          fields: [
            ...(input.actorTag ? [{ name: "Operatore", value: input.actorTag, inline: true }] : []),
            ...(input.targetTag ? [{ name: "Utente", value: input.targetTag, inline: true }] : []),
          ],
          timestamp: new Date().toISOString(),
          footer: { text: brandName() },
        },
      ],
    });
  } catch (error) {
    console.error("[log] invio canale log fallito", error);
  }
}

/** Esegue un'operazione con retry esponenziale (rate limit / errori temporanei). */
export async function withRetry<T>(
  action: () => Promise<T>,
  options: { attempts?: number; label?: string; baseDelayMs?: number } = {},
): Promise<T> {
  const attempts = options.attempts ?? 3;
  const baseDelay = options.baseDelayMs ?? 500;
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await action();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[retry] ${options.label ?? "operazione"} tentativo ${i + 1}/${attempts} fallito: ${message}`);
      if (i < attempts - 1) await new Promise((resolve) => setTimeout(resolve, baseDelay * 2 ** i));
    }
  }
  throw lastError;
}
