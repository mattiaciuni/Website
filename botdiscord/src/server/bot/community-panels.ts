import path from "node:path";
import {
  AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, CheckboxBuilder, FileUploadBuilder, LabelBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits,
  TextInputBuilder, TextInputStyle, type ButtonInteraction, type Client, type Message, type ModalSubmitInteraction,
} from "discord.js";
import { COMMUNITY_PANELS } from "../../lib/community-panels";
import { RECRUITMENT_CITIZEN_ROLE_ID } from "../../lib/recruitment";
import { lockPanelChannel } from "./channel-guard";
import { discordImage } from "./discord-images";
import { writeLog } from "./logger";
import { buttonRow, errorText, hasComponentCustomId, panel, subtext, text, v2Ephemeral, v2Message } from "./ui";

type Settings = (typeof COMMUNITY_PANELS)[number];
const noMentions = { parse: [] as [] };
const consentLabel = "Le foto inviate saranno pubblicate sui social di Riverside.";
const descriptions: Record<Settings["key"], string> = {
  media: "Condividi uno scatto di Riverside con una breve descrizione. La foto verrà pubblicata qui con il tuo nome e gli altri potranno reagire.",
  contest: `${consentLabel}\n\nCarica la tua foto e aggiungi una didascalia.`,
  roles: "Hai bisogno di un ruolo su Discord, come Governo, LSPD, EMS o un ruolo legato alla tua attività? Compila il modulo qui sotto!\n\nMODULO DI RICHIESTA\n• Nome e cognome IC\n• Ruolo richiesto\n• Fazione o attività di appartenenza\n• Motivo della richiesta\n• Chi ha approvato il tuo ingresso nella fazione o attività?",
  bugs: "Hai trovato un bug? Descrivi il problema e come riprodurlo. La segnalazione verrà inviata in privato allo staff.",
};

function isPhoto(entry: Settings) {
  return entry.key === "media" || entry.key === "contest";
}

export async function publishCommunityPanels(client: Client) {
  const links = [];
  for (const entry of COMMUNITY_PANELS) {
    const channel = await client.channels.fetch(entry.channelId);
    if (channel?.type !== ChannelType.GuildText || channel.guildId !== process.env.DISCORD_GUILD_ID) throw new Error(`Canale non valido: ${entry.key}`);
    const id = `community:open:${entry.key}`;
    const matches = (message: Message) => message.author.id === client.user?.id && message.flags.has(MessageFlags.IsComponentsV2)
      && hasComponentCustomId(message.components, id);
    const pins = await channel.messages.fetchPins();
    const original = pins.items.find(({ message }) => matches(message))?.message
      ?? (await channel.messages.fetch({ limit: 50 })).find(matches);
    const c = panel({ title: errorText(entry.title), description: errorText(descriptions[entry.key]),
      imageUrl: `attachment://${entry.file}`, imageFirst: true, accentColor: null });
    c.addActionRowComponents(buttonRow(new ButtonBuilder().setStyle(ButtonStyle.Primary).setLabel(entry.action).setCustomId(id)));
    await lockPanelChannel(channel, "Pubblicazione solo tramite modulo Riverside");
    if (isPhoto(entry)) {
      await channel.permissionOverwrites.edit(RECRUITMENT_CITIZEN_ROLE_ID, { AddReactions: true, ReadMessageHistory: true },
        { reason: "I cittadini possono reagire alle foto pubblicate" });
    }
    const payload = {
      ...v2Message(c), allowedMentions: noMentions,
      files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", entry.file), { name: entry.file })],
    };
    const sent = original ? await original.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    if (!sent.pinned) await sent.pin();
    links.push(sent.url);
  }
  return links.join(" · ");
}

const roleQuestions = [
  ["ic", "Nome e cognome IC"], ["role", "Ruolo richiesto"], ["faction", "Fazione o attività di appartenenza"],
  ["reason", "Motivo della richiesta"], ["approved", "Chi ha approvato il tuo ingresso nella fazione o attività?"],
] as const;
const bugQuestions = [
  ["subject", "Titolo"], ["context", "Dove e quando è successo?"], ["description", "Descrizione del bug"],
  ["steps", "Passaggi per riprodurlo"],
] as const;

function question(id: string, label: string, long = false) {
  const row = new LabelBuilder().setTextInputComponent(new TextInputBuilder().setCustomId(id).setRequired(true)
    .setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short).setMaxLength(long ? 1000 : 180));
  return label.length <= 45 ? row.setLabel(label) : row.setLabel("Approvazione ingresso").setDescription(label);
}

function upload(required: boolean) {
  return new LabelBuilder().setLabel(required ? "Carica la tua immagine" : "Screenshot facoltativo")
    .setDescription("PNG, JPEG o WebP, massimo 6 MB")
    .setFileUploadComponent(new FileUploadBuilder().setCustomId("photo").setRequired(required).setMinValues(required ? 1 : 0).setMaxValues(1));
}

export function communityModal(entry: Settings) {
  const modal = new ModalBuilder().setCustomId(`community:send:${entry.key}`).setTitle(entry.title);
  if (isPhoto(entry)) {
    modal.addLabelComponents(upload(true), question("caption", "Descrizione della foto", true));
    if (entry.key === "contest") modal.addLabelComponents(new LabelBuilder().setLabel("Pubblicazione sui social").setDescription(consentLabel)
      .setCheckboxComponent(new CheckboxBuilder().setCustomId("socials")));
  } else if (entry.key === "roles") {
    modal.addLabelComponents(...roleQuestions.map(([id, label]) => question(id, label, id === "reason")));
  } else {
    modal.addLabelComponents(...bugQuestions.map(([id, label]) => question(id, label, id === "description" || id === "steps")), upload(false));
  }
  return modal;
}

type FormInteraction = ButtonInteraction | ModalSubmitInteraction;

async function respond(interaction: FormInteraction, title: string, body: string) {
  const c = panel({ title: errorText(title), description: errorText(body), accentColor: null });
  if (interaction.deferred) await interaction.editReply(v2Message(c));
  else await interaction.reply(v2Ephemeral(c));
}

export async function handleCommunityPanel(interaction: FormInteraction): Promise<void> {
  const [, action, key, extra] = interaction.customId.split(":");
  const entry = COMMUNITY_PANELS.find((panel) => panel.key === key);
  const channel = interaction.channel;
  if (!entry || extra !== undefined || channel?.type !== ChannelType.GuildText || channel.id !== entry.channelId
    || interaction.guildId !== process.env.DISCORD_GUILD_ID || interaction.user.bot
    || (interaction.isButton() ? action !== "open" : action !== "send")) {
    await respond(interaction, "MODULO NON DISPONIBILE", "Apri il pannello nel canale corretto.");
    return;
  }
  if (interaction.isModalSubmit()) await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const member = await channel.guild.members.fetch({ user: interaction.user.id, force: true }).catch(() => null);
  if (!member || !channel.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel)) {
    await respond(interaction, "ACCESSO RISERVATO", "Non puoi utilizzare il modulo di questo canale.");
    return;
  }
  if (interaction.isButton()) {
    await interaction.showModal(communityModal(entry));
    return;
  }
  try {
    const photo = isPhoto(entry);
    if (entry.key === "contest" && !interaction.fields.getCheckbox("socials")) {
      await respond(interaction, "CONSENSO NECESSARIO", "Accetta la pubblicazione sui social per partecipare al contest.");
      return;
    }
    const sourceFile = entry.key === "roles" ? null : interaction.fields.getUploadedFiles("photo")?.first();
    if (photo && !sourceFile) throw new Error("Allega una foto prima di inviare.");
    const file = sourceFile ? await discordImage(sourceFile, entry.key) : null;
    const staffChannel = "staffChannelId" in entry ? await channel.guild.channels.fetch(entry.staffChannelId) : null;
    if (!photo && (staffChannel?.type !== ChannelType.GuildText
      || !staffChannel.permissionOverwrites.cache.get(channel.guild.id)?.deny.has(PermissionFlagsBits.ViewChannel)
      || staffChannel.permissionsFor(RECRUITMENT_CITIZEN_ROLE_ID)?.has(PermissionFlagsBits.ViewChannel) !== false)) {
      throw new Error("Il recapito staff non è disponibile. Nessun dato è stato pubblicato.");
    }
    const destination = staffChannel?.type === ChannelType.GuildText ? staffChannel : channel;
    const details = photo ? [] : (entry.key === "roles" ? roleQuestions : bugQuestions).map(([id, label]) => {
      const answer = interaction.fields.getTextInputValue(id).trim();
      if (!answer) throw new Error(`Compila il campo: ${label}.`);
      return `${errorText(label)}\n${answer}`;
    });
    const caption = photo ? interaction.fields.getTextInputValue("caption").trim() : "";
    if (photo && !caption) throw new Error("Scrivi una descrizione della foto.");
    const c = panel({
      title: entry.title, description: errorText(`Inviato da ${member.displayName}`), accentColor: null,
      thumbnailUrl: member.displayAvatarURL({ size: 128 }),
    });
    if (photo) c.addTextDisplayComponents(text(caption));
    else {
      c.addTextDisplayComponents(text(errorText(`Discord ID: ${member.id}`)));
      for (const detail of details) c.addTextDisplayComponents(text(detail));
    }
    if (file) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${file.name}`)));
    if (entry.key === "contest") c.addTextDisplayComponents(subtext("Pubblicazione sui social Riverside autorizzata dall’autore."));
    const sent = await destination.send({ ...v2Message(c), allowedMentions: noMentions, files: file ? [file] : [],
      nonce: interaction.id, enforceNonce: true });
    if (photo) await Promise.allSettled(["❤️", "🔥"].map((emoji) => sent.react(emoji)));
    await writeLog(interaction.client, {
      type: photo ? "USER" : "STAFF", module: "community", action: entry.title, description: "Invio dal modulo Discord",
      actorId: member.id, actorTag: member.user.tag, notify: false,
      meta: { type: entry.key, sourceChannelId: channel.id, destinationChannelId: destination.id, messageId: sent.id,
        ...(entry.key === "contest" ? { socialConsent: true } : {}) },
    });
    await respond(interaction, photo ? "FOTO PUBBLICATA" : "RICHIESTA INVIATA",
      photo ? `La foto è online.\n${sent.url}` : "Il tuo modulo è stato inoltrato allo staff in privato.");
  } catch (error) {
    console.error("[community] invio modulo", error);
    await respond(interaction, "INVIO NON COMPLETATO", error instanceof Error && !error.name.startsWith("DiscordAPI")
      ? error.message : "Non è stato possibile confermare l’invio. Riprova tra poco.");
  }
}
