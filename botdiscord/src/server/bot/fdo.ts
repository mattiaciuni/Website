import path from "node:path";
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, MessageFlags, ModalBuilder,
  TextInputBuilder, TextInputStyle, type ButtonInteraction, type ChatInputCommandInteraction, type Client, type ModalSubmitInteraction,
} from "discord.js";
import { db } from "../../lib/db";
import { FDO_CHANNEL_ID, FDO_CITIZEN_ROLE_ID, FDO_DEPARTMENTS } from "../../lib/fdo";
import { lockPanelChannel } from "./channel-guard";
import { writeLog } from "./logger";
import { buttonRow, errorText, hasComponentCustomId, panel, subtext, text, v2Message } from "./ui";

const BANNER = "comunicazioni-fdo.png";
const MODULE = "fdo-communications";
const noMentions = { parse: [] as [] };

export function fdoPanel() {
  const container = panel({
    title: errorText("COMUNICAZIONI FDO"),
    description: errorText("Avvisi ufficiali di Governo, LSPD ed EMS. Usa il pulsante del tuo reparto per pubblicare."),
    imageUrl: `attachment://${BANNER}`,
    imageFirst: true,
    accentColor: null,
  });
  container.addActionRowComponents(buttonRow(...FDO_DEPARTMENTS.map((department) =>
    new ButtonBuilder().setStyle(ButtonStyle.Secondary).setEmoji(department.emoji)
      .setCustomId(`fdo:open:${department.key}`).setLabel(department.label))));
  return container;
}

export async function publishFdoPanel(client: Client): Promise<string> {
  const channel = await client.channels.fetch(FDO_CHANNEL_ID);
  if (channel?.type !== ChannelType.GuildText || channel.guildId !== process.env.DISCORD_GUILD_ID) {
    throw new Error("Canale Comunicazioni FDO non disponibile nel server Riverside.");
  }
  const config = await db.moduleConfig.findUnique({ where: { key: MODULE } });
  const saved = config?.settings as { messageId?: string } | null | undefined;
  const known = typeof saved?.messageId === "string" ? await channel.messages.fetch(saved.messageId) : null;
  const existing = known ?? (await channel.messages.fetch({ limit: 50 })).find((message) =>
    message.author.id === client.user?.id && hasComponentCustomId(message.components, "fdo:open:governo"));
  if (existing && (existing.author.id !== client.user?.id || !existing.flags.has(MessageFlags.IsComponentsV2)
    || !hasComponentCustomId(existing.components, "fdo:open:governo"))) throw new Error("Il riferimento salvato non corrisponde al pannello FDO.");

  await lockPanelChannel(channel, "Comunicazioni FDO: pubblicazione esclusivamente tramite il bot");
  for (const id of [FDO_CITIZEN_ROLE_ID, ...FDO_DEPARTMENTS.map((department) => department.roleId)]) {
    await channel.permissionOverwrites.edit(id, { ViewChannel: true, ReadMessageHistory: true, SendMessages: false },
      { reason: "I comunicati sono consultabili; la pubblicazione usa il pannello FDO" });
  }
  const payload = {
    ...v2Message(fdoPanel()), allowedMentions: noMentions,
    files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", BANNER), { name: BANNER })],
  };
  const message = existing ? await existing.edit({ ...payload, attachments: [] })
    : await channel.send({ ...payload, nonce: `fdo-${channel.id}`, enforceNonce: true });
  await db.moduleConfig.upsert({
    where: { key: MODULE },
    create: { key: MODULE, enabled: true, settings: { channelId: channel.id, messageId: message.id } },
    update: { settings: { channelId: channel.id, messageId: message.id } },
  });
  if (!message.pinned) await message.pin();
  return message.url;
}

type FdoInteraction = ButtonInteraction | ChatInputCommandInteraction | ModalSubmitInteraction;

function neutralizeMentions(message: string): string {
  return message.replace(/<@(?=[!&]?\d+>)|@(?:everyone|here)\b/gi, (mention) => mention.replace("@", "@\u200b"));
}

async function reply(interaction: FdoInteraction, title: string, message: string) {
  const payload = {
    ...v2Message(panel({ title: errorText(title), description: errorText(message), accentColor: null })),
    allowedMentions: noMentions,
  };
  if (interaction.deferred) await interaction.editReply(payload);
  else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });
}

export async function handleFdo(interaction: FdoInteraction): Promise<void> {
  const [, action, key, extra] = interaction.isChatInputCommand()
    ? ["fdo", "open", interaction.options.getString("reparto", true), undefined]
    : interaction.customId.split(":");
  const department = FDO_DEPARTMENTS.find((entry) => entry.key === key);
  const channel = interaction.channel;
  if (!department || extra !== undefined || channel?.type !== ChannelType.GuildText
    || channel.id !== FDO_CHANNEL_ID || !interaction.guild || interaction.guildId !== process.env.DISCORD_GUILD_ID
    || (interaction.isModalSubmit() ? action !== "send" : action !== "open") || interaction.user.bot) {
    await reply(interaction, "OPERAZIONE NON DISPONIBILE", "Apri il pannello ufficiale Comunicazioni FDO.");
    return;
  }
  if (interaction.isModalSubmit()) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = await interaction.guild.members.fetch({ user: interaction.user.id, force: true }).catch(() => null);
  if (!member?.roles.cache.has(department.roleId)) {
    await reply(interaction, "ACCESSO RISERVATO", `Solo chi possiede il ruolo ${department.label} può pubblicare i comunicati di questo reparto.`);
    return;
  }
  if (!interaction.isModalSubmit()) {
    const modal = new ModalBuilder().setCustomId(`fdo:send:${department.key}`).setTitle(`Comunicato · ${department.label}`)
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("title")
          .setLabel("Titolo (facoltativo)").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(100)),
        new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("body")
          .setLabel("Scrivi il comunicato").setPlaceholder("Testo libero: puoi usare paragrafi, elenchi e Markdown Discord.")
          .setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(2000)),
      );
    await interaction.showModal(modal);
    return;
  }
  const title = interaction.fields.getTextInputValue("title").trim() || `Comunicato ${department.label}`;
  const body = interaction.fields.getTextInputValue("body").trim();
  if (!body) {
    await reply(interaction, "TESTO OBBLIGATORIO", "Scrivi il testo del comunicato.");
    return;
  }
  const container = panel({
    title: errorText(`${department.emoji} ${neutralizeMentions(title).replace(/\s+/g, " ")}`),
    description: neutralizeMentions(body),
    accentColor: null,
  });
  container.addTextDisplayComponents(text(errorText(`${department.signature} ${department.emoji}`)));
  container.addTextDisplayComponents(text(`<@&${FDO_CITIZEN_ROLE_ID}>`));
  container.addTextDisplayComponents(subtext(`RIVERSIDE HUB · ${department.label}`));
  const sent = await channel.send({
    ...v2Message(container),
    allowedMentions: { parse: [], roles: [FDO_CITIZEN_ROLE_ID] },
    nonce: interaction.id,
    enforceNonce: true,
  }).catch((error: unknown) => {
    console.error("[fdo] pubblicazione non completata", error);
    return null;
  });
  if (!sent) {
    await reply(interaction, "COMUNICATO NON PUBBLICATO", "Non è stato possibile confermare la pubblicazione su Discord.");
    return;
  }
  await writeLog(interaction.client, {
    type: "STAFF", module: MODULE, action: "Comunicato FDO pubblicato",
    description: `Comunicato ${department.label} pubblicato in Comunicazioni FDO.`,
    actorId: member.id, actorTag: member.user.tag, notify: false,
    meta: { department: department.key, requiredRole: department.roleId, channelId: channel.id, messageId: sent.id },
  });
  await reply(interaction, "COMUNICATO PUBBLICATO", `Il comunicato ${department.label} è online.\n${sent.url}`);
}
