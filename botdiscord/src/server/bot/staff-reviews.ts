import {
  ActionRowBuilder,
  AttachmentBuilder,
  ComponentType,
  MessageFlags,
  ModalBuilder,
  SectionBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThumbnailBuilder,
  type Client,
  type GuildMember,
  type MessageCreateOptions,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type TextChannel,
  type User,
} from "discord.js";
import path from "node:path";
import { db } from "../../lib/db";
import { appendFooter, errorText, hasComponentCustomId, panel, selectRow, subtext, text, v2Message } from "./ui";
import { writeLog } from "./logger";

const STAFF_ROLE_ID = process.env.STAFF_ROLE_ID ?? "1579487312004259894";
function displayName(member: GuildMember): string {
  return (member.nickname ?? member.user.displayName ?? member.user.username).slice(0, 100);
}

/** Pubblica (o ri-pubblica) il pannello recensioni staff nel canale indicato. */
export async function postStaffReviewPanel(client: Client, channelId: string): Promise<string> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error("Canale recensioni staff non valido o non accessibile.");
  }
  const textChannel = channel as TextChannel;

  const members = await textChannel.guild.members.fetch();
  const staff = [...members.values()]
    .filter((member) => !member.user.bot && member.roles.cache.has(STAFF_ROLE_ID))
    .sort((a, b) => displayName(a).localeCompare(displayName(b), "it"))
    .slice(0, 25);

  if (staff.length === 0) throw new Error("Nessun membro con il ruolo Staff di Riverside trovato.");

  const banner = path.join(process.cwd(), "public", "panels", "recensioni-staff.png");
  const container = panel({
    title: "Recensioni Staff · Riverside RP",
    description:
      "Seleziona dal menu il membro dello staff da valutare, poi compila il modulo con voto e note.\n\nLe recensioni restano visibili solo in questo canale.",
    imageUrl: "attachment://recensioni-staff.png",
    imageFirst: true,
    accentColor: null,
  });
  const select = new StringSelectMenuBuilder()
    .setCustomId("staffreview:pick")
    .setPlaceholder("Seleziona un membro dello staff")
    .addOptions(
      staff.map((member) => ({
        label: displayName(member),
        description: member.user.tag.slice(0, 100),
        value: member.id,
      })),
    );
  container.addActionRowComponents(selectRow(select));
  appendFooter(container, "Riverside RP · Recensioni Staff");

  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(banner, { name: "recensioni-staff.png" })],
  };

  const history = await textChannel.messages.fetch({ limit: 50 });
  const previous = history.filter(
    (message) => message.author.id === client.user?.id && hasComponentCustomId(message.components, "staffreview:pick"),
  );
  const target = previous.find((message) => message.flags.has(MessageFlags.IsComponentsV2));
  const sent = target ? await target.edit({ ...payload, attachments: [] }) : await textChannel.send(payload);
  if (!sent.pinned) await sent.pin().catch(() => null);
  for (const message of previous.values()) {
    if (message.id !== sent.id) await message.delete();
  }

  await writeLog(client, {
    type: "STAFF",
    module: "staff_reviews",
    action: "Pannello recensioni staff pubblicato",
    description: `Pannello recensioni pubblicato in #${textChannel.name} con ${staff.length} membri dello staff selezionabili.`,
    meta: { channelId, messageId: sent.id },
  });

  return `Pannello recensioni staff pubblicato (${staff.length} membri)`;
}

/** Selezione del membro staff -> apertura del modulo di recensione. */
export async function handleStaffReviewSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const staffId = interaction.values[0];
  if (!interaction.guild || !/^\d{15,25}$/.test(staffId)) {
    await interaction.reply({ content: errorText("Membro non valido."), ephemeral: true });
    return;
  }
  const member = await interaction.guild.members.fetch(staffId).catch(() => null);
  if (!member) {
    await interaction.reply({ content: errorText("Membro non più presente nel server."), ephemeral: true });
    return;
  }

  const modal = new ModalBuilder()
    .setCustomId(`staffreview:modal:${member.id}`)
    .setTitle(`Recensione · ${displayName(member)}`.slice(0, 45));
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("rating")
        .setLabel("Voto da 1 a 5")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(1)
        .setPlaceholder("5"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("strengths")
        .setLabel("Punti di forza")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setMaxLength(1000),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("improvements")
        .setLabel("Aree di miglioramento")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setMaxLength(1000),
    ),
  );
  await interaction.showModal(modal);
}

export function staffReviewMessage(
  staff: GuildMember,
  reviewer: User,
  review: { rating: number; strengths: string | null; improvements: string | null; id?: string },
): MessageCreateOptions {
  const container = panel({
    title: review.id ? "Recensione Staff" : "Recensione Staff · TEST",
    accentColor: null,
  });
  const stars = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(
        text(`### Membro valutato\n<@${staff.id}>\n**Voto:** ${stars} (${review.rating}/5)`),
      )
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(staff.displayAvatarURL({ size: 128 }))),
  );
  const notes = [
    review.strengths && `### Punti di forza\n${review.strengths}`,
    review.improvements && `### Aree di miglioramento\n${review.improvements}`,
  ].filter(Boolean);
  if (notes.length > 0) container.addTextDisplayComponents(text(notes.join("\n\n")));
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text(`**Recensore**\n<@${reviewer.id}>`))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(reviewer.displayAvatarURL({ size: 128 }))),
  );
  container.addTextDisplayComponents(
    subtext(review.id ? `Riverside RP · Recensione ${review.id.slice(0, 8)}` : "Riverside RP · Anteprima di prova"),
  );
  return { ...v2Message(container), allowedMentions: { parse: [] } };
}

/** Salvataggio della recensione e pubblicazione della scheda nel canale. */
export async function handleStaffReviewModal(interaction: ModalSubmitInteraction): Promise<void> {
  const staffId = interaction.customId.split(":")[2] ?? "";
  const rating = Number(interaction.fields.getTextInputValue("rating").trim());
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    await interaction.reply({ content: errorText("Il voto deve essere un numero da 1 a 5."), ephemeral: true });
    return;
  }
  const strengths = interaction.fields.getTextInputValue("strengths").trim() || null;
  const improvements = interaction.fields.getTextInputValue("improvements").trim() || null;

  const staffMember = interaction.guild
    ? await interaction.guild.members.fetch(staffId).catch(() => null)
    : null;
  if (!staffMember) {
    await interaction.reply({ content: errorText("Membro dello staff non trovato."), ephemeral: true });
    return;
  }

  const review = await db.staffReview.create({
    data: {
      staffDiscordId: staffMember.id,
      staffTag: staffMember.user.tag,
      reviewerId: interaction.user.id,
      reviewerTag: interaction.user.tag,
      rating,
      strengths,
      improvements,
    },
  });

  if (interaction.channel?.isTextBased() && !interaction.channel.isDMBased()) {
    await (interaction.channel as TextChannel)
      .send(staffReviewMessage(staffMember, interaction.user, review))
      .catch(() => null);
  }
  await writeLog(interaction.client, {
    type: "STAFF",
    module: "staff_reviews",
    action: "Recensione staff registrata",
    description: `${interaction.user.tag} ha valutato ${staffMember.user.tag} con ${rating}/5.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: staffMember.id,
    targetTag: staffMember.user.tag,
    meta: { reviewId: review.id, rating },
  });

  await interaction.reply({ content: `Recensione registrata per ${staffMember.user.tag}.`, ephemeral: true });
}
