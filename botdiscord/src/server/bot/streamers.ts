import { ActionRowBuilder, ButtonBuilder, ButtonStyle, type Client, type TextChannel } from "discord.js";
import { db } from "../../lib/db";
import { brandEmbed } from "./embeds";
import { getStreamConfig, isModuleEnabled } from "./config";
import { fetchLiveStreams, twitchConfigured, type TwitchStream } from "./twitch";
import { writeLog, withRetry } from "./logger";

let lastTwitchErrorAt = 0;

function renderTemplate(template: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    template,
  ).slice(0, 4000);
}

/**
 * Controlla le dirette degli streamer autorizzati.
 * Un solo messaggio per sessione live; il messaggio viene aggiornato al termine.
 */
export async function pollStreams(client: Client): Promise<void> {
  if (!(await isModuleEnabled("streamers"))) return;
  const config = await getStreamConfig();
  if (!config.enabled) return;
  if (!twitchConfigured()) return;

  const streamers = await db.streamer.findMany({
    where: { enabled: true, verified: true, twitchLogin: { not: null } },
  });
  if (streamers.length === 0) return;

  let live: Map<string, TwitchStream>;
  try {
    live = await fetchLiveStreams(streamers.map((streamer) => streamer.twitchLogin!).filter(Boolean));
  } catch (error) {
    const now = Date.now();
    if (now - lastTwitchErrorAt > 10 * 60 * 1000) {
      lastTwitchErrorAt = now;
      await writeLog(client, {
        type: "SYSTEM",
        module: "streamers",
        action: "API Twitch non disponibile",
        description: `Polling live fallito: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
    return;
  }

  for (const streamer of streamers) {
    const login = (streamer.twitchLogin ?? "").toLowerCase();
    if (!login) continue;
    const stream = live.get(login);
    const openSession = await db.streamSession.findFirst({
      where: { streamerId: streamer.id, endedAt: null },
      orderBy: { startedAt: "desc" },
    });

    if (stream && !openSession) {
      const session = await db.streamSession.create({
        data: {
          streamerId: streamer.id,
          externalId: stream.id,
          title: stream.title,
          gameName: stream.gameName,
          thumbnailUrl: stream.thumbnailUrl,
          channelId: config.channelId,
        },
      });
      if (!config.channelId) {
        await writeLog(client, {
          type: "SYSTEM",
          module: "streamers",
          action: "Canale notifiche mancante",
          description: `Live di ${streamer.displayName} rilevata ma nessun canale notifiche configurato.`,
        });
        continue;
      }
      const channel = await client.channels.fetch(config.channelId).catch(() => null);
      if (!channel?.isTextBased() || channel.isDMBased()) {
        await writeLog(client, {
          type: "SYSTEM",
          module: "streamers",
          action: "Canale notifiche non valido",
          description: `Canale ${config.channelId} non raggiungibile: live di ${streamer.displayName} non notificata.`,
        });
        continue;
      }
      const embed = brandEmbed({
        title: renderTemplate(config.titleTemplate, { streamer: stream.userName, game: stream.gameName || "—" }),
        description: renderTemplate(config.message, {
          streamer: stream.userName,
          game: stream.gameName || "—",
          title: stream.title,
        }),
        color: 0x9146ff,
        fields: [
          { name: "Streamer", value: `[${stream.userName}](https://twitch.tv/${stream.userLogin})`, inline: true },
          { name: "Categoria", value: stream.gameName || "—", inline: true },
          { name: "Titolo", value: stream.title.slice(0, 900) || "—", inline: false },
        ],
        thumbnail: config.showThumbnail ? stream.thumbnailUrl : undefined,
        footer: "Riverside RP · LIVE",
      });
      try {
        const message = await withRetry(
          () =>
            (channel as TextChannel).send({
              content: config.mentionRoleId ? `<@&${config.mentionRoleId}>` : undefined,
              embeds: [embed],
              components: [
                new ActionRowBuilder<ButtonBuilder>().addComponents(
                  new ButtonBuilder()
                    .setLabel("Guarda la diretta")
                    .setStyle(ButtonStyle.Link)
                    .setURL(`https://twitch.tv/${stream.userLogin}`),
                ),
              ],
            }),
          { label: "notifica live" },
        );
        await db.streamSession.update({
          where: { id: session.id },
          data: { messageId: message.id, channelId: channel.id },
        });
        await writeLog(client, {
          type: "USER",
          module: "streamers",
          action: "Live notificata",
          description: `Diretta di ${streamer.displayName} notificata in #${(channel as TextChannel).name}.`,
          targetId: streamer.discordId,
          targetTag: streamer.displayName,
          meta: { streamId: stream.id, title: stream.title, game: stream.gameName },
        });
      } catch (error) {
        await writeLog(client, {
          type: "SYSTEM",
          module: "streamers",
          action: "Notifica live fallita",
          description: `Impossibile inviare la notifica di ${streamer.displayName}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        });
      }
      continue;
    }

    if (!stream && openSession) {
      await db.streamSession.update({ where: { id: openSession.id }, data: { endedAt: new Date() } });
      if (openSession.channelId && openSession.messageId) {
        const channel = await client.channels.fetch(openSession.channelId).catch(() => null);
        if (channel?.isTextBased() && !channel.isDMBased()) {
          const message = await (channel as TextChannel).messages.fetch(openSession.messageId).catch(() => null);
          if (message) {
            await message
              .edit({
                embeds: [
                  brandEmbed({
                    title: "Diretta terminata",
                    description: `La diretta di **${streamer.displayName}** è terminata.`,
                    color: 0x8a8f98,
                    footer: "Riverside RP · LIVE",
                  }),
                ],
                components: [],
              })
              .catch(() => null);
          }
        }
      }
      await writeLog(client, {
        type: "USER",
        module: "streamers",
        action: "Live terminata",
        description: `La diretta di ${streamer.displayName} è terminata.`,
        targetId: streamer.discordId,
        targetTag: streamer.displayName,
        meta: { sessionId: openSession.id },
      });
    }
  }
}

/** Controllo immediato richiesto dal pannello. */
export async function forceStreamCheck(client: Client): Promise<string> {
  await pollStreams(client);
  return "Controllo dirette eseguito";
}
