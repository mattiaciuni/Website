import {
  OverwriteType,
  PermissionFlagsBits,
  type Message,
  type TextChannel,
} from "discord.js";
import { db } from "../../lib/db";
import { FDO_CHANNEL_ID } from "../../lib/fdo";
import { COMMUNITY_PANELS } from "../../lib/community-panels";

/**
 * Canali "sola lettura": il pannello deve restare pulito e solo il bot può
 * pubblicare. I permessi Discord non bastano per gli amministratori (bypassano
 * gli overwrite), quindi il bot cancella anche i loro messaggi.
 */

const CACHE_MS = 60_000;
const FORM_CHANNELS = new Set<string>([FDO_CHANNEL_ID, ...COMMUNITY_PANELS.map((entry) => entry.channelId)]);
let cachedIds: Set<string> | null = null;
let cachedAt = 0;

async function lockedChannelIds(): Promise<Set<string>> {
  if (cachedIds && Date.now() - cachedAt < CACHE_MS) return cachedIds;
  const ids = new Set<string>();
  try {
    const config = await db.moduleConfig.findUnique({ where: { key: "tickets" } });
    const settings = (config?.settings as Record<string, unknown> | null) ?? {};
    if (typeof settings.panelChannelId === "string" && settings.panelChannelId) {
      ids.add(settings.panelChannelId);
    }
    if (Array.isArray(settings.lockedChannelIds)) {
      for (const id of settings.lockedChannelIds) {
        if (typeof id === "string" && id) ids.add(id);
      }
    }
  } catch (error) {
    console.error("[guard] lettura canali bloccati fallita", error);
  }
  cachedIds = ids;
  cachedAt = Date.now();
  return ids;
}

export function invalidateLockedChannels(): void {
  cachedIds = null;
  cachedAt = 0;
}

/**
 * Rende il canale in sola lettura per tutti (staff incluso) e garantisce al bot
 * i permessi necessari per pubblicare, modificare e cancellare i messaggi.
 */
export async function lockPanelChannel(
  channel: TextChannel,
  reason = "Canale pannello in sola lettura: solo il bot può scrivere",
): Promise<void> {
  const guild = channel.guild;
  const everyone = guild.roles.everyone;

  // Blocca la scrittura per @everyone.
  await channel.permissionOverwrites.edit(
    everyone,
    {
      SendMessages: false,
      SendMessagesInThreads: false,
      CreatePublicThreads: false,
      CreatePrivateThreads: false,
      AddReactions: false,
    },
    { reason },
  );

  // Rimuove eventuali eccezioni che consentono di scrivere (es. ruoli staff).
  for (const [id, overwrite] of channel.permissionOverwrites.cache) {
    if (overwrite.type !== OverwriteType.Role) continue;
    if (id === everyone.id) continue;
    if (
      !overwrite.allow.has(PermissionFlagsBits.SendMessages) &&
      !overwrite.allow.has(PermissionFlagsBits.SendMessagesInThreads) &&
      !overwrite.allow.has(PermissionFlagsBits.CreatePublicThreads) &&
      !overwrite.allow.has(PermissionFlagsBits.CreatePrivateThreads)
    ) {
      continue;
    }
    await channel.permissionOverwrites.edit(
      id,
      {
        SendMessages: false,
        SendMessagesInThreads: false,
        CreatePublicThreads: false,
        CreatePrivateThreads: false,
      },
      { reason },
    );
  }

  // Eccezione esplicita per il bot.
  const me = guild.members.me ?? (await guild.members.fetchMe());
  await channel.permissionOverwrites.edit(
    me,
    {
      ViewChannel: true,
      ReadMessageHistory: true,
      SendMessages: true,
      SendMessagesInThreads: true,
      AttachFiles: true,
      EmbedLinks: true,
      ManageMessages: true,
      PinMessages: true,
    },
    { reason: "Il bot deve poter pubblicare e mantenere il pannello" },
  );

  invalidateLockedChannels();
}

/** Cancella i messaggi non scritti dal bot nei canali in sola lettura. */
export async function enforceReadonlyChannel(message: Message): Promise<void> {
  if (!message.inGuild()) return;
  if (message.author.id === message.client.user?.id) return;

  if (!FORM_CHANNELS.has(message.channelId) && !(await lockedChannelIds()).has(message.channelId)) return;

  try {
    await message.delete();
    console.warn(`[guard] messaggio rimosso in #${message.channel?.name ?? message.channelId} (autore ${message.author.tag})`);
  } catch (error) {
    console.error(`[guard] impossibile rimuovere messaggio ${message.id} da ${message.channelId}`, error);
  }
}
