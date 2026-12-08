import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ComponentType,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type TextChannel,
} from "discord.js";
import path from "node:path";
import { db } from "../../lib/db";
import { json } from "../../lib/json";
import { brandEmbed } from "./embeds";
import { appendFooter, errorText, hasComponentCustomId, panel, selectRow, v2Message } from "./ui";
import { writeLog } from "./logger";

type Department = {
  key: string;
  label: string;
  emoji: string;
  roleId: string;
  visitLabel: string;
};

const DEPARTMENTS: Department[] = [
  {
    key: "ems",
    label: "EMS",
    emoji: "🏥",
    roleId: "1579487311987609604",
    visitLabel: "Tipo di visita richiesta",
  },
  {
    key: "lspd",
    label: "LSPD",
    emoji: "🚓",
    roleId: "1579487311987609605",
    visitLabel: "Motivo dell'appuntamento",
  },
  {
    key: "governo",
    label: "Governo",
    emoji: "🏛️",
    roleId: "1579487311987609606",
    visitLabel: "Motivo dell'incontro",
  },
];

const CATEGORY_ID = process.env.APPOINTMENT_CATEGORY_ID ?? "1579487316882358309";

function departmentOf(key: string): Department | undefined {
  return DEPARTMENTS.find((entry) => entry.key === key);
}

export async function postAppointmentPanel(client: Client, channelId: string): Promise<string> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error("Canale appuntamenti non valido o non accessibile.");
  }
  const textChannel = channel as TextChannel;

  const bannerName = "richiesta-appuntamenti.png";
  const container = panel({
    title: "Richiedi un appuntamento",
    description:
      "Scegli **EMS**, **LSPD** o **Governo** dal menu e compila il modulo.\n\n⚠️ Per le emergenze, contatta i soccorsi in città.",
    imageUrl: `attachment://${bannerName}`,
    imageFirst: true,
    accentColor: null,
  });

  const select = new StringSelectMenuBuilder()
    .setCustomId("appointment:open")
    .setPlaceholder("Seleziona il dipartimento")
    .addOptions(
      DEPARTMENTS.map((department) => ({
        label: department.label,
        emoji: department.emoji,
        value: department.key,
        description:
          department.key === "ems"
            ? "Visite e appuntamenti con il personale medico"
            : department.key === "lspd"
              ? "Incontri e appuntamenti con la polizia"
              : "Incontri con il Governo di Riverside",
      })),
    );
  container.addActionRowComponents(selectRow(select));

  const history = await textChannel.messages.fetch({ limit: 50 });
  const previous = history.filter(
    (message) => message.author.id === client.user?.id && hasComponentCustomId(message.components, "appointment:open"),
  );
  const target = previous.find((message) => message.flags.has(MessageFlags.IsComponentsV2));
  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", bannerName), { name: bannerName })],
  };
  const sent = target ? await target.edit({ ...payload, attachments: [] }) : await textChannel.send(payload);
  if (!sent.pinned) await sent.pin();
  for (const message of previous.values()) {
    if (message.id !== sent.id) await message.delete();
  }
  await writeLog(client, {
    type: "STAFF",
    module: "appointments",
    action: "Pannello appuntamenti pubblicato",
    description: `Pannello appuntamenti pubblicato in #${textChannel.name}.`,
    meta: { channelId, messageId: sent.id },
  });
  return `Pannello appuntamenti pubblicato in #${textChannel.name} (ID ${sent.id})`;
}

export async function handleAppointmentSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const department = departmentOf(interaction.values[0]);
  if (!department) {
    await interaction.reply({ content: errorText("Dipartimento non valido."), ephemeral: true });
    return;
  }
  const modal = new ModalBuilder()
    .setCustomId(`appointment:modal:${department.key}`)
    .setTitle(`Appuntamento ${department.label}`.slice(0, 45));
  const fields: { id: string; label: string; style: "short" | "long"; required: boolean; max: number }[] = [
    { id: "nome_cognome", label: "Nome e cognome", style: "short", required: true, max: 120 },
    { id: "telefono", label: "Numero di telefono", style: "short", required: true, max: 40 },
    { id: "motivo", label: department.visitLabel, style: "short", required: true, max: 200 },
    { id: "fascia", label: "Giorno e orario preferiti", style: "short", required: true, max: 120 },
    { id: "note", label: "Eventuali informazioni aggiuntive", style: "long", required: false, max: 1000 },
  ];
  for (const field of fields) {
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(field.id)
          .setLabel(field.label.slice(0, 45))
          .setStyle(field.style === "long" ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(field.required)
          .setMaxLength(field.max),
      ),
    );
  }
  await interaction.showModal(modal);
}

export async function handleAppointmentModal(interaction: ModalSubmitInteraction): Promise<void> {
  const department = departmentOf(interaction.customId.split(":")[2] ?? "");
  if (!department) {
    await interaction.reply({ content: errorText("Dipartimento non valido."), ephemeral: true });
    return;
  }
  const applicantName = interaction.fields.getTextInputValue("nome_cognome").trim();
  const phone = interaction.fields.getTextInputValue("telefono").trim();
  const reason = interaction.fields.getTextInputValue("motivo").trim();
  const requestedSlot = interaction.fields.getTextInputValue("fascia").trim();
  const notes = interaction.fields.getTextInputValue("note").trim();
  if (!applicantName || !phone || !reason || !requestedSlot) {
    await interaction.reply({ content: errorText("Compila tutti i campi obbligatori."), ephemeral: true });
    return;
  }
  if (!interaction.guild) {
    await interaction.reply({ content: errorText("Operazione disponibile solo nel server."), ephemeral: true });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const appointment = await db.appointment.create({
    data: {
      department: department.label,
      applicantName,
      discordId: interaction.user.id,
      reason,
      requestedSlot,
      details: json({ phone, notes }),
      status: "SCHEDULED",
    },
  });

  const embed = brandEmbed({
    title: `Richiesta appuntamento · ${department.label}`,
    description: "Richiesta ricevuta dal modulo Discord. Il personale del dipartimento può confermare o annullare l'appuntamento.",
    fields: [
      { name: "Richiedente", value: `<@${interaction.user.id}> · ${interaction.user.tag}`, inline: true },
      { name: "Nome e cognome", value: applicantName, inline: true },
      { name: "Telefono", value: phone, inline: true },
      { name: department.visitLabel, value: reason.slice(0, 1024), inline: false },
      { name: "Giorno e orario preferiti", value: requestedSlot.slice(0, 1024), inline: false },
      ...(notes ? [{ name: "Informazioni aggiuntive", value: notes.slice(0, 1024), inline: false }] : []),
    ],
    footer: `Riverside RP · Appuntamenti ${department.label}`,
  });

  let delivered = false;
  try {
    const guild = interaction.guild;
    const category = await interaction.client.channels.fetch(CATEGORY_ID).catch(() => null);
    const channel = await guild.channels.create({
      name: `appuntamento-${department.key}-${interaction.user.username}`
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "-")
        .slice(0, 90),
      type: ChannelType.GuildText,
      parent: category?.type === ChannelType.GuildCategory ? category.id : undefined,
      topic: `Appuntamento ${department.label} · ${interaction.user.tag}`,
      reason: `Richiesta appuntamento ${department.label} di ${interaction.user.tag}`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: interaction.client.user?.id ?? guild.members.me?.id ?? "",
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.ManageChannels,
            PermissionFlagsBits.EmbedLinks,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.ManageMessages,
          ],
        },
        {
          id: interaction.user.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AttachFiles,
          ],
        },
        {
          id: department.roleId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        },
      ],
    });

    const sent = await (channel as TextChannel).send({
      content: `<@${interaction.user.id}> <@&${department.roleId}>`,
      embeds: [embed],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`appointment:confirm:${appointment.id}`)
            .setLabel("Conferma appuntamento")
            .setStyle(ButtonStyle.Success),
          new ButtonBuilder()
            .setCustomId(`appointment:cancel:${appointment.id}`)
            .setLabel("Annulla")
            .setStyle(ButtonStyle.Danger),
        ),
      ],
      allowedMentions: { parse: [], users: [interaction.user.id], roles: [department.roleId] },
    });
    await db.appointment.update({
      where: { id: appointment.id },
      data: { channelId: channel.id, messageId: sent.id },
    });
    delivered = true;
  } catch (error) {
    console.error("[appointments] creazione canale fallita", error);
  }

  await writeLog(interaction.client, {
    type: "USER",
    module: "appointments",
    action: "Richiesta appuntamento inviata",
    description: `Richiesta appuntamento ${department.label} di ${interaction.user.tag}${delivered ? "" : " (canale non creato)"}.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: interaction.user.id,
    targetTag: interaction.user.tag,
    meta: { appointmentId: appointment.id, department: department.key, delivered },
  });

  await interaction.editReply({
    content: delivered
      ? `Richiesta inviata al dipartimento **${department.label}**. Riceverai aggiornamenti in DM.`
      : errorText("Richiesta registrata, ma non è stato possibile creare il canale del dipartimento: contatta un amministratore."),
  });
  await interaction.user
    .send({
      embeds: [
        brandEmbed({
          title: `Richiesta appuntamento ${department.label}`,
          description: `La tua richiesta è stata inviata al dipartimento **${department.label}**.\nGiorno e orario preferiti: ${requestedSlot}`,
          footer: "Riverside RP · Appuntamenti",
        }),
      ],
    })
    .catch(() => null);
}

export async function handleAppointmentButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const appointmentId = parts[2] ?? "";
  if (action !== "confirm" && action !== "cancel") return;

  const appointment = await db.appointment.findUnique({ where: { id: appointmentId } });
  if (!appointment) {
    await interaction.reply({ content: errorText("Appuntamento non trovato."), ephemeral: true });
    return;
  }
  const department = DEPARTMENTS.find((entry) => entry.label === appointment.department);
  if (!department) {
    await interaction.reply({ content: errorText("Dipartimento non configurato."), ephemeral: true });
    return;
  }
  const member = interaction.guild
    ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
    : null;
  if (!member || !member.roles.cache.has(department.roleId)) {
    await interaction.reply({ content: errorText(`Solo il ruolo ${department.label} può gestire questo appuntamento.`), ephemeral: true });
    return;
  }

  const status = action === "confirm" ? "CONFIRMED" : "CANCELLED";
  await db.appointment.update({
    where: { id: appointment.id },
    data: { status, handledByTag: interaction.user.tag },
  });
  await writeLog(interaction.client, {
    type: "STAFF",
    module: "appointments",
    action: status === "CONFIRMED" ? "Appuntamento confermato" : "Appuntamento annullato",
    description: `${interaction.user.tag} ha ${status === "CONFIRMED" ? "confermato" : "annullato"} l'appuntamento ${department.label} di ${appointment.applicantName}.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: appointment.discordId ?? undefined,
    meta: { appointmentId: appointment.id, status },
  });

  const embed = brandEmbed({
    title: `Richiesta appuntamento · ${department.label}`,
    description: `Richiedente: <@${appointment.discordId}>\nStato: **${status === "CONFIRMED" ? "Confermato" : "Annullato"}** da ${interaction.user.tag}.`,
    fields: [
      { name: "Nome e cognome", value: appointment.applicantName, inline: true },
      { name: department.visitLabel, value: appointment.reason.slice(0, 1024), inline: false },
      { name: "Giorno e orario preferiti", value: (appointment.requestedSlot ?? "—").slice(0, 1024), inline: false },
    ],
    color: status === "CONFIRMED" ? 0x3f8f5f : 0xb4453c,
    footer: `Riverside RP · Appuntamenti ${department.label}`,
  });
  await interaction.update({ embeds: [embed], components: [] }).catch(() => null);

  if (appointment.discordId) {
    const user = await interaction.client.users.fetch(appointment.discordId).catch(() => null);
    await user
      ?.send(
        v2Message(
          appendFooter(
            panel({
              title: `Appuntamento ${department.label}`,
              description:
                status === "CONFIRMED"
                  ? "Il tuo appuntamento è stato **confermato**. Presentati all'orario indicato."
                  : "Il tuo appuntamento è stato **annullato**. Puoi inviare una nuova richiesta dal canale appuntamenti.",
              accentColor: status === "CONFIRMED" ? 0x3f8f5f : 0xb4453c,
            }),
            "Riverside RP · Appuntamenti",
          ),
        ),
      )
      .catch(() => null);
  }
}
