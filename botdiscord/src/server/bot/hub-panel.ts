import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, DiscordAPIError, MessageFlags,
  PermissionFlagsBits, SectionBuilder, type Client,
} from "discord.js";
import { db } from "../../lib/db";
import { readHubTemplate, type HubTemplate } from "../../lib/hub-template";
import { errorText, panel, subtext, text, v2Message } from "./ui";

export function hubHome(template: HubTemplate, actionPrefix: string, withBanner: boolean) {
  const container = panel({
    title: errorText(template.title),
    description: errorText(`${template.tagline}\n\n${template.intro}`),
    accentColor: Number.parseInt(template.color.slice(1), 16),
    imageUrl: withBanner ? `attachment://${template.banner}` : undefined,
    imageFirst: true,
  });
  for (const area of template.areas.filter((area) => area.visible)) {
    container.addSectionComponents(
      new SectionBuilder().addTextDisplayComponents(
        text(`### ${errorText(area.label)}`), text(errorText(area.description)),
      ).setButtonAccessory(
        new ButtonBuilder().setStyle(ButtonStyle.Secondary).setCustomId(`${actionPrefix}:${area.key}`).setLabel(area.button),
      ),
    );
  }
  container.addTextDisplayComponents(subtext(template.footer.replace(/\n+/g, " ")));
  return container;
}

export async function publishHub(client: Client, guildId: string, explicit: boolean): Promise<string> {
  const config = await db.hubPanel.findUniqueOrThrow({ where: { guildId } });
  try {
    if (guildId !== process.env.DISCORD_GUILD_ID) throw new Error("Server Hub non autorizzato.");
    const channel = await client.channels.fetch(config.channelId);
    if (channel?.type !== ChannelType.GuildText || channel.guildId !== guildId) throw new Error("Seleziona un canale testuale di Riverside.");
    const template = readHubTemplate(config.template);
    const components = hubHome(template, "rhub:open", true);
    const banner = await readFile(path.join(process.cwd(), "public", "panels", template.banner));
    const payloadHash = createHash("sha256").update(JSON.stringify(components.toJSON())).update(banner).digest("hex");
    const payload = {
      ...v2Message(components), allowedMentions: { parse: [] as [] },
      files: [new AttachmentBuilder(banner, { name: template.banner })],
    };

    let message = config.messageId ? await channel.messages.fetch({ message: config.messageId, force: true }).catch((error: unknown) => {
      if (error instanceof DiscordAPIError && error.code === 10008) return null;
      throw error;
    }) : null;
    if (!message && !explicit) throw new Error("Pannello non trovato. Usa Pubblica o ripubblica esplicitamente.");
    if (message) {
      if (message.author.id !== client.user?.id || !message.flags.has(MessageFlags.IsComponentsV2)) throw new Error("Il messaggio associato non è un pannello Hub modificabile.");
      if (config.payloadHash !== payloadHash) message = await message.edit({ ...payload, attachments: [] });
    } else {
      // Recupero di una pubblicazione interrotta dopo la risposta Discord e prima del salvataggio.
      const recent = await channel.messages.fetch({ limit: 50 });
      message = recent.find((entry) => entry.author.id === client.user?.id && entry.flags.has(MessageFlags.IsComponentsV2)
        && JSON.stringify(entry.components).includes('"rhub:open:')) ?? null;
      if (message) {
        message = await message.edit({ ...payload, attachments: [] });
      } else {
        const nonce = createHash("sha256").update(`${guildId}:${config.channelId}:${config.messageId ?? "first"}`).digest("hex").slice(0, 24);
        message = await channel.send({ ...payload, nonce, enforceNonce: true });
      }
    }

    // Salva subito l'identità: un errore sul pin o sui permessi non provoca un secondo invio.
    await db.hubPanel.update({
      where: { guildId },
      data: { messageId: message.id, payloadHash, publishedVersion: config.version, publishedAt: new Date() },
    });
    if (!message.pinned) await message.pin();
    if (template.readOnly && !channel.permissionOverwrites.cache.get(guildId)?.deny.has(PermissionFlagsBits.SendMessages)) {
      await channel.permissionOverwrites.edit(channel.guild.roles.everyone, {
        SendMessages: false, SendMessagesInThreads: false, CreatePublicThreads: false, CreatePrivateThreads: false,
      }, { reason: "Riverside Hub: canale operativo in sola lettura per @everyone" });
    }
    await db.hubPanel.updateMany({ where: { guildId, version: config.version }, data: { syncStatus: "SYNCED", syncError: null } });
    return `Riverside Hub · ${message.url}`;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    await db.hubPanel.updateMany({ where: { guildId, version: config.version }, data: { syncStatus: "ERROR", syncError: detail.slice(0, 500) } });
    throw error;
  }
}
