import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ComponentType,
  escapeMarkdown,
  GuildMember,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type Guild,
  type Message,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type TextChannel,
} from "discord.js";
import path from "node:path";
import type { Prisma, TicketCategory } from "@prisma/client";
import { db } from "../../lib/db";
import { hubStreamerRoleId } from "../hub-access";
import { notifyHub } from "./hub-notifications";
import { json } from "../../lib/json";
import { FIELDS_PER_MODAL, parseFields, parseReasons, type TicketField } from "../../lib/discord-types";
import { brandEmbed } from "./embeds";
import { appendFooter, clamp, errorText, hasComponentCustomId, panel, selectRow, separator, subtext, text, v2Message } from "./ui";
import { lockPanelChannel } from "./channel-guard";
import { getTicketCategory, isModuleEnabled, listTicketCategories, invalidateConfigCache } from "./config";
import { writeLog, withRetry } from "./logger";
import { memberCan, visibleRoleIdsFor, type TicketAbility } from "./ticket-permissions";

type TicketWithCategory = Prisma.TicketGetPayload<{ include: { category: true } }>;

const STATUS_LABELS: Record<string, string> = {
  OPEN: "Aperto",
  IN_PROGRESS: "In lavorazione",
  WAITING_USER: "In attesa utente",
  WAITING_STAFF: "In attesa staff",
  RESOLVED: "Risolto",
  CLOSED: "Chiuso",
};

const PRIORITY_LABELS: Record<string, string> = {
  LOW: "Bassa",
  NORMAL: "Normale",
  HIGH: "Alta",
  URGENT: "Urgente",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function ticketNumberLabel(number: number): string {
  return `#${String(number).padStart(4, "0")}`;
}

function answersOf(formData: unknown): Record<string, string> {
  if (!formData || typeof formData !== "object") return {};
  const data = formData as Record<string, unknown>;
  const answers = (data.answers ?? {}) as Record<string, unknown>;
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers)) result[key] = String(value ?? "");
  return result;
}

function ticketText(value: string) {
  return escapeMarkdown(value).replace(/[<>]/g, (character) => character === "<" ? "‹" : "›")
    .replace(/@/g, "@\u200b");
}

export function buildTicketPanel(
  ticket: TicketWithCategory,
  categories: { key: string; label: string }[],
  avatarUrl: string,
) {
  const answers = answersOf(ticket.formData);
  const labels = new Map(parseFields(ticket.category.formFields).map((field) => [field.key, field.label]));
  const openedAt = Math.floor(ticket.createdAt.getTime() / 1000);
  const assignee = ticket.assignedToId ? `<@${ticket.assignedToId}>` : ticketText(ticket.assignedToTag ?? "Non assegnato");
  const summary = panel({
    title: `🎫 ${ticketText(ticket.category.label)} · ${ticketNumberLabel(ticket.number)}`,
    thumbnailUrl: avatarUrl,
    accentColor: null,
  });
  summary.addTextDisplayComponents(
    text(`Aperto da <@${ticket.ownerId}>`),
    subtext(`${STATUS_LABELS[ticket.status] ?? ticket.status} · Priorità ${PRIORITY_LABELS[ticket.priority]?.toLowerCase() ?? ticket.priority} · <t:${openedAt}:f>`),
  );
  const fields = Object.entries(answers).filter(([, answer]) => answer.trim()).slice(0, FIELDS_PER_MODAL);
  if (ticket.reason || fields.length) {
    summary.addSeparatorComponents(separator());
    if (ticket.reason) summary.addTextDisplayComponents(text(`**Motivo** · ${clamp(ticketText(ticket.reason), 240)}`));
    for (const [key, answer] of fields) {
      const label = clamp(ticketText(labels.get(key) ?? (key === "description" ? "Descrizione della richiesta" : key)), 100);
      summary.addTextDisplayComponents(text(`**${label}**\n${clamp(ticketText(answer), 3850)}`));
    }
  }
  const actions = panel({ accentColor: null });
  actions.addTextDisplayComponents(subtext(`GESTIONE TICKET · Operatore: ${assignee}`));
  actions.addActionRowComponents(...ticketComponents(categories, ticket.status === "CLOSED"));
  return v2Message(summary, actions);
}

function ticketComponents(categories: { key: string; label: string }[], closed: boolean) {
  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("ticket:claim").setLabel("Prendi in carico").setStyle(ButtonStyle.Primary).setDisabled(closed),
    new ButtonBuilder().setCustomId("ticket:unclaim").setLabel("Rilascia").setStyle(ButtonStyle.Secondary).setDisabled(closed),
    new ButtonBuilder().setCustomId("ticket:close").setLabel("Chiudi").setStyle(ButtonStyle.Danger).setDisabled(closed),
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("ticket:transcript").setLabel("Trascrizione").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:adduser").setLabel("Aggiungi utente").setStyle(ButtonStyle.Secondary).setDisabled(closed),
    new ButtonBuilder().setCustomId("ticket:removeuser").setLabel("Rimuovi utente").setStyle(ButtonStyle.Secondary).setDisabled(closed),
    new ButtonBuilder().setCustomId("ticket:reopen").setLabel("Riapri").setStyle(ButtonStyle.Secondary).setDisabled(!closed),
  );
  const rows: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [row1, row2];

  const priority = new StringSelectMenuBuilder()
    .setCustomId("ticket:priority")
    .setPlaceholder("Cambia priorità")
    .setDisabled(closed)
    .addOptions(
      Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ label, value })),
    );
  rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(priority));

  if (categories.length > 0) {
    const transfer = new StringSelectMenuBuilder()
      .setCustomId("ticket:transfer")
      .setPlaceholder("Trasferisci reparto")
      .setDisabled(closed)
      .addOptions(
        categories.slice(0, 25).map((category) => ({ label: category.label.slice(0, 100), value: category.key })),
      );
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(transfer));
  }
  return rows;
}

/** Una categoria è utilizzabile solo se attiva e se il suo modulo è attivo. */
async function categoryAvailable(category: TicketCategory): Promise<boolean> {
  if (!category.enabled) return false;
  return isModuleEnabled(category.moduleKey || "tickets");
}

const CATEGORY_EMOJI: Record<string, string> = {
  generale: "🎫",
  partner: "🤝",
  fazioni: "⚔️",
  attivita: "🏪",
  convalida: "🪪",
  ssteam: "🛡️",
  donazioni: "💎",
  streamer: "📺",
  supporto: "🆘",
};

function categoryEmoji(category: TicketCategory): string | undefined {
  return category.emoji || CATEGORY_EMOJI[category.key] || undefined;
}

type TicketPanelPreset = {
  title: string;
  description: string;
  bannerFile: string;
  bannerName: string;
  /** Categorie esplicite del pannello. */
  categoryKeys?: string[];
  /** Mostra tutte le categorie attive, ignorando il filtro globale. */
  useAllCategories?: boolean;
};

const DEFAULT_TICKET_PANEL: TicketPanelPreset = {
  title: "Supporto Globale · Riverside RP",
  description:
    "Seleziona dal menu la categoria che corrisponde alla tua richiesta.\nIl sistema aprirà un canale privato con lo staff competente e riceverai una conferma in DM.",
  bannerFile: "supporto-globale.png",
  bannerName: "supporto-globale.png",
};

/** Pannelli con layout dedicato per canale. */
const TICKET_PANEL_PRESETS: Record<string, TicketPanelPreset> = {
  // #📥・ᴛɪᴄᴋᴇᴛ — pannello Ticket Assistenza (tutte le categorie).
  "1579487314865037352": {
    title: "Ticket Assistenza · Riverside RP",
    description:
      "Seleziona dal menu la categoria che corrisponde alla tua richiesta.\nIl sistema aprirà un canale privato con lo staff competente e riceverai una conferma in DM.",
    bannerFile: "ticket-assistenza.png",
    bannerName: "ticket-assistenza.png",
    useAllCategories: true,
  },
  // #❓・ꜱᴜᴘᴘᴏʀᴛᴏ-ɢʟᴏʙᴀʟᴇ — pannello Supporto Globale (solo Informazioni e Partner).
  "1579487314285957228": {
    title: "Supporto Globale · Riverside RP",
    description:
      "Seleziona dal menu la categoria che corrisponde alla tua richiesta.\nIl sistema aprirà un canale privato con lo staff competente e riceverai una conferma in DM.",
    bannerFile: "supporto-globale.png",
    bannerName: "supporto-globale.png",
    categoryKeys: ["generale", "partner"],
  },
};

export async function postTicketPanel(channel: TextChannel, categoryKeys?: string[]): Promise<void> {
  if (!(await isModuleEnabled("tickets"))) throw new Error("Modulo ticket disattivato dal pannello");
  const panelConfig = await db.moduleConfig.findUnique({ where: { key: "tickets" } });
  const panelSettings = (panelConfig?.settings as Record<string, unknown> | null) ?? {};
  const configuredKeys = Array.isArray(panelSettings.panelCategoryKeys)
    ? panelSettings.panelCategoryKeys.filter((key): key is string => typeof key === "string" && key.length > 0)
    : [];

  const preset = TICKET_PANEL_PRESETS[channel.id] ?? DEFAULT_TICKET_PANEL;
  const all = await listTicketCategories();
  let selected: Set<string> | null = null;
  if (categoryKeys?.length) {
    selected = new Set(categoryKeys);
  } else if (preset.categoryKeys?.length) {
    selected = new Set(preset.categoryKeys);
  } else if (!preset.useAllCategories && configuredKeys.length) {
    selected = new Set(configuredKeys);
  }

  const categories: TicketCategory[] = [];
  for (const category of all) {
    if (selected && !selected.has(category.key)) continue;
    if (await categoryAvailable(category)) categories.push(category);
  }
  if (categories.length === 0) throw new Error("Nessuna categoria ticket attiva");

  // Riusa il pannello esistente (edit sul posto) ed elimina eventuali duplicati.
  let target: Message | null = null;
  const history = await channel.messages.fetch({ limit: 50 }).catch(() => null);
  if (history) {
    for (const message of history.values()) {
      if (message.author.id !== channel.client.user?.id) continue;
      if (!hasComponentCustomId(message.components, "ticket:open")) continue;
      if (!target) {
        target = message;
        continue;
      }
      await message.delete().catch(() => null);
    }
  }

  const container = panel({
    title: preset.title,
    description: preset.description,
    imageUrl: `attachment://${preset.bannerName}`,
    imageFirst: true,
    accentColor: null,
  });

  const select = new StringSelectMenuBuilder()
    .setCustomId("ticket:open")
    .setPlaceholder("Seleziona una categoria")
    .addOptions(
      categories.slice(0, 25).map((category) => ({
        label: category.label.slice(0, 100),
        description: (category.description || undefined)?.slice(0, 100),
        emoji: categoryEmoji(category),
        value: category.key,
      })),
    );
  container.addActionRowComponents(selectRow(select));

  const banner = path.join(process.cwd(), "public", "panels", preset.bannerFile);
  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(banner, { name: preset.bannerName })],
  };

  // Un pannello legacy (embed) non può essere convertito in Components V2 via edit.
  const reuse = target && target.flags.has(MessageFlags.IsComponentsV2) ? target : null;
  const sent = reuse ? await reuse.edit({ ...payload, attachments: [] }) : await channel.send(payload);
  if (!sent.pinned) await sent.pin().catch(() => null);
  if (target && !reuse) await target.delete().catch(() => null);
  await lockPanelChannel(channel).catch((error) => {
    console.error("[tickets] blocco canale pannello fallito", error);
  });

  const existing = await db.moduleConfig.findUnique({ where: { key: "tickets" } });
  const settings = (existing?.settings as Record<string, unknown> | null) ?? {};
  const panels =
    settings.ticketPanels && typeof settings.ticketPanels === "object"
      ? { ...(settings.ticketPanels as Record<string, unknown>) }
      : {};
  panels[channel.id] = { messageId: sent.id, title: preset.title };
  const locked = new Set<string>(
    Array.isArray(settings.lockedChannelIds)
      ? settings.lockedChannelIds.filter((id): id is string => typeof id === "string" && id.length > 0)
      : [],
  );
  locked.add(channel.id);

  const keepDefault = typeof settings.panelChannelId === "string" && settings.panelChannelId.length > 0;
  const nextSettings: Record<string, unknown> = {
    ...settings,
    ...(keepDefault ? {} : { panelChannelId: channel.id, panelMessageId: sent.id }),
    ticketPanels: panels,
    lockedChannelIds: [...locked],
  };
  if (settings.panelChannelId === channel.id) nextSettings.panelMessageId = sent.id;

  await db.moduleConfig.upsert({
    where: { key: "tickets" },
    create: {
      key: "tickets",
      enabled: true,
      settings: nextSettings as Prisma.InputJsonValue,
    },
    update: { settings: nextSettings as Prisma.InputJsonValue },
  });
  invalidateConfigCache();
}

async function buildTicketModal(category: TicketCategory, reason: string | null): Promise<ModalBuilder> {
  let fields: TicketField[] = parseFields(category.formFields).slice(0, FIELDS_PER_MODAL);
  if (fields.length === 0) {
    fields = [{ key: "description", label: "Descrizione", style: "long", required: true }];
  }
  const modal = new ModalBuilder()
    .setCustomId(`ticket:modal:${category.key}:${reason ?? "-"}`)
    .setTitle(`Ticket · ${category.label}`.slice(0, 45));
  for (const field of fields) {
    const input = new TextInputBuilder()
      .setCustomId(`f_${field.key}`.slice(0, 100))
      .setLabel(field.label.slice(0, 45))
      .setStyle(field.style === "long" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(field.required !== false)
      .setMaxLength(Math.min(Math.max(field.maxLength ?? 500, 1), 4000));
    if (field.placeholder) input.setPlaceholder(field.placeholder.slice(0, 100));
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  }
  return modal;
}

async function requireStreamerRole(
  interaction: StringSelectMenuInteraction | ModalSubmitInteraction,
  category: TicketCategory,
): Promise<boolean> {
  if (category.key !== "streamer") return true;
  const member = interaction.member;
  const roleId = await hubStreamerRoleId(interaction.guildId ?? process.env.DISCORD_GUILD_ID ?? "");
  const hasRole = member && (Array.isArray(member.roles)
    ? member.roles.includes(roleId)
    : member.roles.cache.has(roleId));
  if (hasRole) return true;
  await interaction.reply({
    content: errorText("Per aprire un Ticket Streamer serve il ruolo Streamer Riverside."),
    flags: MessageFlags.Ephemeral,
  });
  return false;
}

/** Step 1: l'utente sceglie la categoria dal pannello. */
export async function handleCategorySelect(interaction: StringSelectMenuInteraction): Promise<void> {
  if (!(await isModuleEnabled("tickets"))) {
    await interaction.reply({ content: errorText("Il sistema ticket è momentaneamente disattivato."), ephemeral: true });
    return;
  }
  const category = await getTicketCategory(interaction.values[0]);
  if (!category || !(await categoryAvailable(category))) {
    await interaction.reply({ content: errorText("Categoria non disponibile."), ephemeral: true });
    return;
  }
  if (!(await requireStreamerRole(interaction, category))) return;
  const reasons = parseReasons(category.reasons);
  if (reasons.length === 0) {
    await interaction.showModal(await buildTicketModal(category, null));
    return;
  }
  const select = new StringSelectMenuBuilder()
    .setCustomId(`ticket:reason:${category.key}`)
    .setPlaceholder("Seleziona la motivazione")
    .addOptions(reasons.slice(0, 25).map((reason) => ({ label: reason.label.slice(0, 100), value: reason.value.slice(0, 100) })));
  const reasonPanel = panel({ title: errorText(category.label), description: errorText("Seleziona la motivazione per continuare.") });
  reasonPanel.addActionRowComponents(selectRow(select));
  await interaction.reply({ ...v2Message(reasonPanel), flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
}

/** Step 2: motivazione scelta -> modal con i campi configurati. */
export async function handleReasonSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const categoryKey = interaction.customId.split(":")[2];
  const category = await getTicketCategory(categoryKey);
  if (!category || !(await categoryAvailable(category))) {
    await interaction.reply({ content: errorText("Categoria non disponibile."), ephemeral: true });
    return;
  }
  if (!(await requireStreamerRole(interaction, category))) return;
  await interaction.showModal(await buildTicketModal(category, interaction.values[0]));
}

async function nextTicketNumber(): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key: "ticket" },
    create: { key: "ticket", value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

async function createTicketChannel(client: Client, ticket: TicketWithCategory) {
  const guild = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "");
  if (!guild) throw new Error("Server Discord non trovato");
  if (!ticket.category.parentChannelId) {
    throw new Error(`Categoria "${ticket.category.label}": canale categoria Discord non configurato`);
  }
  const roleIds = await visibleRoleIdsFor(ticket.category);
  const permissions = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    {
      id: client.user?.id ?? guild.members.me?.id ?? "",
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
      id: ticket.ownerId,
      allow: [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.ReadMessageHistory,
        PermissionFlagsBits.AttachFiles,
      ],
    },
    ...roleIds.map((id) => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
    })),
  ];

  return guild.channels.create({
    name: `ticket-${String(ticket.number).padStart(4, "0")}`,
    type: ChannelType.GuildText,
    parent: ticket.category.parentChannelId,
    topic: `Ticket ${ticketNumberLabel(ticket.number)} · ${ticket.category.label} · ${ticket.ownerTag}`,
    permissionOverwrites: permissions,
    reason: `Apertura ticket ${ticketNumberLabel(ticket.number)}`,
  });
}

async function ticketAvatar(channel: TextChannel, ownerId: string, knownAvatar?: string) {
  if (knownAvatar) return knownAvatar;
  const member = await channel.guild.members.fetch(ownerId).catch(() => null);
  if (member) return member.displayAvatarURL({ size: 256 });
  const user = await channel.client.users.fetch(ownerId).catch(() => null);
  return user?.displayAvatarURL({ size: 256 }) ?? "https://cdn.discordapp.com/embed/avatars/0.png";
}

export async function sendTicketPanelMessage(channel: TextChannel, ticket: TicketWithCategory, knownAvatar?: string): Promise<void> {
  const [categories, avatar] = await Promise.all([listTicketCategories(), ticketAvatar(channel, ticket.ownerId, knownAvatar)]);
  await channel.send({
    ...buildTicketPanel(ticket, categories, avatar),
    allowedMentions: { parse: [], users: [ticket.ownerId] },
  });
}

/** Step 3: invio del modal -> creazione del canale e del record ticket. */
export async function handleTicketModal(interaction: ModalSubmitInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const categoryKey = parts[2];
  const reasonValue = parts.slice(3).join(":") || "-";
  const category = await getTicketCategory(categoryKey);
  if (!category || !(await categoryAvailable(category))) {
    await interaction.reply({ content: errorText("Categoria non disponibile."), ephemeral: true });
    return;
  }
  if (!interaction.guild) {
    await interaction.reply({ content: errorText("Operazione disponibile solo nel server."), ephemeral: true });
    return;
  }

  if (!(await requireStreamerRole(interaction, category))) return;
  const fields = parseFields(category.formFields);
  const effectiveFields =
    fields.length > 0 ? fields.slice(0, FIELDS_PER_MODAL) : [{ key: "description", label: "Descrizione", style: "long" as const, required: true }];
  const answers: Record<string, string> = {};
  const missing: string[] = [];
  for (const field of effectiveFields) {
    const value = interaction.fields.getTextInputValue(`f_${field.key}`.slice(0, 100)).trim();
    if (field.required !== false && !value) missing.push(field.label);
    answers[field.key] = value;
  }
  if (missing.length > 0) {
    await interaction.reply({ content: errorText(`Campi obbligatori mancanti: ${missing.join(", ")}.`), ephemeral: true });
    return;
  }

  if (category.key !== "streamer" && !category.openToEveryone) {
    const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
    if (!member || !(await memberCan(member, category, "open"))) {
      await interaction.reply({
        content: errorText("Non hai i permessi per aprire un ticket in questa categoria."),
        ephemeral: true,
      });
      return;
    }
  }

  const openCount = await db.ticket.count({
    where: { ownerId: interaction.user.id, status: { notIn: ["CLOSED"] } },
  });
  if (openCount >= category.maxOpenPerUser) {
    await interaction.reply({
      content: errorText(`Hai già ${openCount} ticket aperti. Chiudi i ticket esistenti prima di aprirne un altro.`),
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const number = await nextTicketNumber();
  const created = await db.ticket.create({
    data: {
      number,
      categoryId: category.id,
      ownerId: interaction.user.id,
      ownerTag: interaction.user.tag,
      status: "OPEN",
      priority: category.priority,
      reason:
        reasonValue === "-"
          ? null
          : parseReasons(category.reasons).find((reason) => reason.value === reasonValue)?.label ?? reasonValue,
      formData: json({ answers }),
    },
    include: { category: true },
  });

  try {
    const channel = await withRetry(() => createTicketChannel(interaction.client, created), { label: "createTicketChannel" });
    const ticket = await db.ticket.update({
      where: { id: created.id },
      data: { channelId: channel.id },
      include: { category: true },
    });
    await db.ticketEvent.create({
      data: {
        ticketId: ticket.id,
        type: "APERTURA",
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        detail: `Ticket aperto nella categoria ${category.label}.`,
      },
    });
    const avatar = interaction.member instanceof GuildMember
      ? interaction.member.displayAvatarURL({ size: 256 })
      : interaction.user.displayAvatarURL({ size: 256 });
    await sendTicketPanelMessage(channel as TextChannel, ticket, avatar);
    await notifyHub(interaction.client, {
      eventKey: `ticket.open:${ticket.id}`, discordId: ticket.ownerId, ticketId: ticket.id,
      title: `Ticket ${ticketNumberLabel(ticket.number)} aperto`,
      body: `La tua richiesta nella categoria ${category.label} è stata aperta.\nCanale privato: <#${channel.id}>\nLo staff risponderà direttamente nel ticket.`,
    }).catch((error) => console.error("[hub] notifica apertura ticket", error));
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "tickets",
      action: "Ticket aperto",
      description: `Ticket ${ticketNumberLabel(ticket.number)} (${category.label}) aperto da ${interaction.user.tag} nel canale #${channel.name}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      targetId: interaction.user.id,
      targetTag: interaction.user.tag,
      meta: { ticketId: ticket.id, number: ticket.number, category: category.key, answers },
    });
    await interaction.editReply({ content: `Ticket aperto: <#${channel.id}>` });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.ticket.update({
      where: { id: created.id },
      data: { status: "CLOSED", closedAt: new Date(), transcriptHtml: `Errore apertura: ${message}` },
    });
    await writeLog(interaction.client, {
      type: "SYSTEM",
      module: "tickets",
      action: "Errore apertura ticket",
      description: `Impossibile creare il canale per il ticket ${ticketNumberLabel(number)}: ${message}`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
    });
    await interaction.editReply({ content: errorText(`Errore durante l'apertura del ticket: ${message}`) });
  }
}

async function ticketFromChannel(channelId: string): Promise<TicketWithCategory | null> {
  return db.ticket.findFirst({ where: { channelId }, include: { category: true } });
}

async function actingMember(
  interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction,
): Promise<GuildMember | null> {
  if (!interaction.guild) return null;
  return (
    interaction.guild.members.cache.get(interaction.user.id) ??
    (await interaction.guild.members.fetch(interaction.user.id).catch(() => null))
  );
}

/** Verifica il permesso specifico della categoria; risponde con errore se negato. */
async function requireAbility(
  interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction,
  ticket: TicketWithCategory,
  ability: TicketAbility,
  member: GuildMember | null,
): Promise<boolean> {
  const allowed = member ? await memberCan(member, ticket.category, ability) : false;
  if (allowed) return true;
  const payload = {
    content: errorText("La tua categoria non è autorizzata a questa operazione su questo ticket."),
    ephemeral: true,
  };
  if (interaction.replied || interaction.deferred) {
    await interaction.editReply({ content: payload.content }).catch(() => null);
  } else {
    await interaction.reply(payload).catch(() => null);
  }
  return false;
}

const ticketPanelUpdates = new Map<string, Promise<string>>();

export function refreshTicketMessage(client: Client, ticketId: string, source?: Message): Promise<string> {
  const pending = ticketPanelUpdates.get(ticketId) ?? Promise.resolve("");
  const update = pending.catch(() => "").then(async () => {
    const ticket = await db.ticket.findUnique({ where: { id: ticketId }, include: { category: true } });
    if (!ticket?.channelId) return "Canale del ticket assente";
    const channel = await client.channels.fetch(ticket.channelId);
    if (channel?.type !== ChannelType.GuildText || channel.guildId !== process.env.DISCORD_GUILD_ID) return "Canale del ticket non disponibile";
    const isTicketPanel = (message: Message) => message.author.id === client.user?.id
      && hasComponentCustomId(message.components, "ticket:claim")
      && hasComponentCustomId(message.components, "ticket:close");
    let message = source?.channelId === channel.id && isTicketPanel(source) ? source : undefined;
    let before: string | undefined;
    while (!message) {
      const batch = await channel.messages.fetch({ limit: 100, before });
      message = batch.find(isTicketPanel);
      if (batch.size < 100) break;
      before = batch.lastKey();
    }
    if (!message) return "Pannello originale non trovato";
    const [categories, avatar] = await Promise.all([listTicketCategories(), ticketAvatar(channel, ticket.ownerId)]);
    const edited = await message.edit({
      ...buildTicketPanel(ticket, categories, avatar),
      ...(message.flags.has(MessageFlags.IsComponentsV2) ? {} : { content: null, embeds: [] }),
      allowedMentions: { parse: [] },
    });
    return edited.url;
  });
  ticketPanelUpdates.set(ticketId, update);
  return update.finally(() => {
    if (ticketPanelUpdates.get(ticketId) === update) ticketPanelUpdates.delete(ticketId);
  });
}

async function updateTicketPanel(client: Client, ticketId: string, source?: Message) {
  await refreshTicketMessage(client, ticketId, source).catch((error) => console.error("[tickets] aggiornamento pannello", ticketId, error));
}

export async function buildTranscript(channel: TextChannel): Promise<string> {
  const collected: { author: string; authorId: string; content: string; createdAt: Date; attachments: string[] }[] = [];
  let before: string | undefined;
  for (let page = 0; page < 5; page++) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (batch.size === 0) break;
    for (const message of batch.values()) {
      collected.push({
        author: message.author.tag,
        authorId: message.author.id,
        content: message.content,
        createdAt: message.createdAt,
        attachments: [...message.attachments.values()].map((attachment) => attachment.url),
      });
    }
    before = batch.last()?.id;
    if (batch.size < 100) break;
  }
  collected.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const rows = collected
    .map(
      (message) => `<div class="msg"><div class="meta"><strong>${escapeHtml(message.author)}</strong> · ${escapeHtml(
        message.createdAt.toISOString().replace("T", " ").slice(0, 19),
      )}</div><div class="body">${escapeHtml(message.content).replace(/\n/g, "<br>")}${
        message.attachments.length
          ? `<div class="att">${message.attachments.map((url) => `<a href="${escapeHtml(url)}">${escapeHtml(url)}</a>`).join("<br>")}</div>`
          : ""
      }</div></div>`,
    )
    .join("\n");
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Trascrizione ${escapeHtml(
    channel.name,
  )}</title><style>body{background:#141517;color:#e9eaec;font-family:system-ui,sans-serif;padding:32px}h1{font-size:18px;margin:0 0 4px}p.sub{color:#9aa0a6;font-size:13px;margin:0 0 24px}.msg{border-bottom:1px solid #2a2d31;padding:12px 0}.meta{font-size:12px;color:#9aa0a6;margin-bottom:4px}.body{font-size:14px;white-space:normal}.att a{color:#7ea2ff;font-size:12px}</style></head><body><h1>#${escapeHtml(
    channel.name,
  )}</h1><p class="sub">Trascrizione generata da Riverside RP · ${collected.length} messaggi</p>${rows}</body></html>`;
}

async function sendTranscriptToLog(client: Client, ticket: TicketWithCategory, html: string): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) return;
  const guild = await db.discordGuild.findUnique({ where: { discordId: guildId } });
  if (!guild?.logChannelId) return;
  const channel = await client.channels.fetch(guild.logChannelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return;
  await (channel as TextChannel)
    .send({
      content: `Trascrizione ticket ${ticketNumberLabel(ticket.number)} · ${ticket.category.label} · ${ticket.ownerTag}`,
      files: [{ attachment: Buffer.from(html, "utf8"), name: `ticket-${ticket.number}.html` }],
    })
    .catch(() => null);
}

export async function closeTicket(
  client: Client,
  ticketId: string,
  actorId: string | null,
  actorTag: string,
  reason: string | null,
): Promise<string> {
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, include: { category: true } });
  if (!ticket) throw new Error("Ticket non trovato");
  if (ticket.status === "CLOSED") return "Ticket già chiuso";

  let transcript: string | null = null;
  const channel = ticket.channelId ? await client.channels.fetch(ticket.channelId).catch(() => null) : null;
  if (channel?.isTextBased() && !channel.isDMBased()) {
    try {
      transcript = await buildTranscript(channel as TextChannel);
    } catch (error) {
      await writeLog(client, {
        type: "SYSTEM",
        module: "tickets",
        action: "Trascrizione fallita",
        description: `Trascrizione del ticket ${ticketNumberLabel(ticket.number)} non generata: ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const now = new Date();
    const changed = await tx.ticket.updateMany({
      where: { id: ticket.id, status: { not: "CLOSED" } },
      data: { status: "CLOSED", closedAt: now, closedById: actorId, transcriptHtml: transcript ?? ticket.transcriptHtml, lastActivityAt: now },
    });
    if (!changed.count) return null;
    await tx.ticketEvent.create({
      data: { ticketId: ticket.id, type: "CHIUSURA", actorId, actorTag, detail: reason ? `Ticket chiuso: ${reason}` : "Ticket chiuso." },
    });
    const notification = await tx.hubNotification.create({
      data: {
        eventKey: `ticket.close:${ticket.id}:${now.toISOString()}`, discordId: ticket.ownerId, ticketId: ticket.id,
        title: `Ticket ${ticketNumberLabel(ticket.number)} chiuso`,
        body: `Il tuo ticket nella categoria ${ticket.category.label} è stato chiuso.`,
      },
    });
    const closed = await tx.ticket.findUniqueOrThrow({
      where: { id: ticket.id }, include: { category: true, hubFeedback: { select: { ticketId: true } } },
    });
    return { closed, notification };
  });
  if (!updated) return "Ticket già chiuso";
  await writeLog(client, {
    type: "TICKET",
    module: "tickets",
    action: "Ticket chiuso",
    description: `Ticket ${ticketNumberLabel(ticket.number)} (${ticket.category.label}) chiuso da ${actorTag}${reason ? `: ${reason}` : "."}`,
    actorId,
    actorTag,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId: ticket.id, reason },
  });

  if (transcript) await sendTranscriptToLog(client, updated.closed, transcript);

  if (channel?.isTextBased() && !channel.isDMBased()) {
    await (channel as TextChannel)
      .send({
        ...v2Message(panel({
          title: "Ticket chiuso",
          description: `${ticketText(actorTag)} ha chiuso la richiesta.`,
          accentColor: null,
        })),
        allowedMentions: { parse: [] },
      })
      .catch(() => null);
  }

  await notifyHub(client, {
    eventKey: updated.notification.eventKey, discordId: ticket.ownerId, ticketId: ticket.id,
    title: updated.notification.title, body: updated.notification.body,
  }, { feedback: !updated.closed.hubFeedback })
    .catch((error) => console.error("[hub] notifica chiusura ticket", error));

  if (channel?.isTextBased() && !channel.isDMBased()) {
    // Cancellazione differita: la risposta effimera dell'interazione (es. conferma
    // di chiusura dal modal) vive nel canale e se lo eliminassimo subito Discord
    // risponderebbe "Unknown Message".
    setTimeout(() => {
      void (channel as TextChannel).delete(`Ticket ${ticketNumberLabel(ticket.number)} chiuso`).catch(() => null);
    }, 8000);
  }
  return `Ticket ${ticketNumberLabel(ticket.number)} chiuso`;
}

export async function reopenTicket(
  client: Client,
  ticketId: string,
  actorId: string | null,
  actorTag: string,
): Promise<string> {
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, include: { category: true } });
  if (!ticket) throw new Error("Ticket non trovato");
  if (ticket.status !== "CLOSED" && ticket.status !== "RESOLVED") throw new Error("Il ticket è già aperto");

  const channel = await createTicketChannel(client, ticket);
  const updated = await db.ticket.update({
    where: { id: ticket.id },
    data: { status: "OPEN", channelId: channel.id, closedAt: null, closedById: null, lastActivityAt: new Date() },
    include: { category: true },
  });
  await db.ticketEvent.create({
    data: { ticketId: ticket.id, type: "RIAPERTURA", actorId, actorTag, detail: "Ticket riaperto." },
  });
  await writeLog(client, {
    type: "TICKET",
    module: "tickets",
    action: "Ticket riaperto",
    description: `Ticket ${ticketNumberLabel(ticket.number)} riaperto da ${actorTag} nel canale #${channel.name}.`,
    actorId,
    actorTag,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId: ticket.id },
  });
  await sendTicketPanelMessage(channel as TextChannel, updated);
  return `Ticket ${ticketNumberLabel(ticket.number)} riaperto in <#${channel.id}>`;
}

/** Handler dei pulsanti e dei menu dentro un ticket. */
export async function handleTicketButton(interaction: ButtonInteraction): Promise<void> {
  const action = interaction.customId.split(":")[1];
  const channelId = interaction.channelId;
  const ticket = await ticketFromChannel(channelId);
  if (!ticket) {
    await interaction.reply({ content: errorText("Questo canale non è collegato a un ticket."), ephemeral: true });
    return;
  }
  const member = await actingMember(interaction);
  const abilityByAction: Record<string, TicketAbility> = {
    claim: "claim",
    unclaim: "claim",
    close: "close",
    reopen: "reopen",
    transcript: "transcribe",
    adduser: "addParticipants",
    removeuser: "addParticipants",
  };
  const ability = abilityByAction[action];
  if (ability && !(await requireAbility(interaction, ticket, ability, member))) return;

  if (action === "claim") {
    if (ticket.status === "CLOSED") {
      await interaction.reply({ content: "Ticket chiuso.", ephemeral: true });
      return;
    }
    const updated = await db.ticket.update({
      where: { id: ticket.id },
      data: { assignedToId: interaction.user.id, assignedToTag: interaction.user.tag, status: "IN_PROGRESS", lastActivityAt: new Date() },
      include: { category: true },
    });
    await db.ticketEvent.create({
      data: { ticketId: ticket.id, type: "CLAIM", actorId: interaction.user.id, actorTag: interaction.user.tag, detail: "Ticket preso in carico." },
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "tickets",
      action: "Claim",
      description: `${interaction.user.tag} ha preso in carico il ticket ${ticketNumberLabel(ticket.number)}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      meta: { ticketId: ticket.id },
    });
    await interaction.reply({ content: "Ticket assegnato a te.", ephemeral: true });
    await updateTicketPanel(interaction.client, updated.id, interaction.message);
    return;
  }

  if (action === "unclaim") {
    const updated = await db.ticket.update({
      where: { id: ticket.id },
      data: { assignedToId: null, assignedToTag: null, status: "OPEN", lastActivityAt: new Date() },
      include: { category: true },
    });
    await db.ticketEvent.create({
      data: { ticketId: ticket.id, type: "UNCLAIM", actorId: interaction.user.id, actorTag: interaction.user.tag, detail: "Ticket rilasciato." },
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "tickets",
      action: "Unclaim",
      description: `${interaction.user.tag} ha rilasciato il ticket ${ticketNumberLabel(ticket.number)}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      meta: { ticketId: ticket.id },
    });
    await interaction.reply({ content: "Ticket rilasciato.", ephemeral: true });
    await updateTicketPanel(interaction.client, updated.id, interaction.message);
    return;
  }

  if (action === "close") {
    const modal = new ModalBuilder().setCustomId("ticket:closemodal").setTitle("Chiudi ticket");
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("close_reason")
          .setLabel("Motivo di chiusura (facoltativo)")
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(300),
      ),
    );
    await interaction.showModal(modal);
    return;
  }

  if (action === "reopen") {
    try {
      const result = await reopenTicket(interaction.client, ticket.id, interaction.user.id, interaction.user.tag);
      await interaction.reply({ content: result, ephemeral: true });
    } catch (error) {
      await interaction.reply({ content: errorText(error instanceof Error ? error.message : "Errore"), ephemeral: true });
    }
    return;
  }

  if (action === "transcript") {
    if (!interaction.channel?.isTextBased() || interaction.channel.isDMBased()) return;
    await interaction.deferReply({ ephemeral: true });
    try {
      const html = await buildTranscript(interaction.channel as TextChannel);
      await db.ticket.update({
        where: { id: ticket.id },
        data: { transcriptHtml: html },
      });
      await sendTranscriptToLog(interaction.client, ticket, html);
      await interaction.editReply({ content: "Trascrizione rigenerata e inviata al canale di log." });
      await db.ticketEvent.create({
        data: { ticketId: ticket.id, type: "TRASCRIZIONE", actorId: interaction.user.id, actorTag: interaction.user.tag, detail: "Trascrizione generata." },
      });
    } catch (error) {
      await interaction.editReply({ content: errorText(`Errore: ${error instanceof Error ? error.message : String(error)}`) });
    }
    return;
  }

  if (action === "adduser" || action === "removeuser") {
    const modal = new ModalBuilder()
      .setCustomId(`ticket:${action}modal`)
      .setTitle(action === "adduser" ? "Aggiungi utente al ticket" : "Rimuovi utente dal ticket");
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("user_ids")
          .setLabel("ID utente (separati da virgola)")
          .setStyle(TextInputStyle.Short)
          .setRequired(true)
          .setMaxLength(300),
      ),
    );
    await interaction.showModal(modal);
  }
}

export async function handleTicketSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const action = interaction.customId.split(":")[1];
  const ticket = await ticketFromChannel(interaction.channelId);
  if (!ticket) {
    await interaction.reply({ content: errorText("Canale non collegato a un ticket."), ephemeral: true });
    return;
  }
  const member = await actingMember(interaction);
  if (!(await requireAbility(interaction, ticket, action === "priority" ? "priority" : "archive", member))) return;

  if (action === "priority") {
    const priority = interaction.values[0] as "LOW" | "NORMAL" | "HIGH" | "URGENT";
    const updated = await db.ticket.update({
      where: { id: ticket.id },
      data: { priority, lastActivityAt: new Date() },
      include: { category: true },
    });
    await db.ticketEvent.create({
      data: {
        ticketId: ticket.id,
        type: "PRIORITÀ",
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        detail: `Priorità impostata a ${PRIORITY_LABELS[priority]}.`,
      },
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "tickets",
      action: "Priorità cambiata",
      description: `${interaction.user.tag} ha impostato il ticket ${ticketNumberLabel(ticket.number)} a priorità ${PRIORITY_LABELS[priority]}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      meta: { ticketId: ticket.id, priority },
    });
    await interaction.reply({ content: `Priorità: ${PRIORITY_LABELS[priority]}.`, ephemeral: true });
    await updateTicketPanel(interaction.client, updated.id, interaction.message);
    return;
  }

  if (action === "transfer") {
    const category = await getTicketCategory(interaction.values[0]);
    if (!category) {
      await interaction.reply({ content: errorText("Categoria non trovata."), ephemeral: true });
      return;
    }
    const channel = interaction.channel;
    if (channel?.type === ChannelType.GuildText) {
      if (category.parentChannelId) await channel.setParent(category.parentChannelId, { lockPermissions: false }).catch(() => null);
      const roleIds = [...new Set([...category.supportRoleIds, ...category.staffRoleIds])].filter(Boolean);
      for (const roleId of roleIds) {
        await channel.permissionOverwrites
          .edit(roleId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true })
          .catch(() => null);
      }
    }
    const updated = await db.ticket.update({
      where: { id: ticket.id },
      data: { categoryId: category.id, lastActivityAt: new Date() },
      include: { category: true },
    });
    await db.ticketEvent.create({
      data: {
        ticketId: ticket.id,
        type: "TRASFERIMENTO",
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        detail: `Trasferito da ${ticket.category.label} a ${category.label}.`,
      },
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "tickets",
      action: "Ticket trasferito",
      description: `Ticket ${ticketNumberLabel(ticket.number)} trasferito da ${ticket.category.label} a ${category.label} da ${interaction.user.tag}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      meta: { ticketId: ticket.id, from: ticket.category.key, to: category.key },
    });
    await interaction.reply({ content: `Ticket trasferito a ${category.label}.`, ephemeral: true });
    await updateTicketPanel(interaction.client, updated.id, interaction.message);
  }
}

export async function handleTicketModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const action = interaction.customId.split(":")[1];
  const ticket = await ticketFromChannel(interaction.channelId ?? "");
  if (!ticket) {
    await interaction.reply({ content: errorText("Canale non collegato a un ticket."), ephemeral: true });
    return;
  }
  const member = await actingMember(interaction);
  const ability: TicketAbility = action === "closemodal" ? "close" : "addParticipants";
  if (!(await requireAbility(interaction, ticket, ability, member))) return;

  if (action === "closemodal") {
    const reason = interaction.fields.getTextInputValue("close_reason").trim() || null;
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await closeTicket(interaction.client, ticket.id, interaction.user.id, interaction.user.tag, reason);
      await interaction.editReply({ content: result });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Se il canale è già stato eliminato la conferma non è più modificabile:
      // non è un guasto e non deve generare un log di errore.
      if (!/unknown message|unknown channel/i.test(message)) {
        await interaction.editReply({ content: errorText(`Errore: ${message}`) }).catch(() => null);
      }
    }
    return;
  }

  if (action === "addusermodal" || action === "removeusermodal") {
    const raw = interaction.fields.getTextInputValue("user_ids");
    const ids = raw
      .split(/[,\s]+/)
      .map((value) => value.replace(/[<@!>]/g, "").trim())
      .filter((value) => /^\d{15,25}$/.test(value));
    if (ids.length === 0) {
      await interaction.reply({ content: errorText("Nessun ID utente valido."), ephemeral: true });
      return;
    }
    const channel = interaction.channel;
    if (!channel || channel.type !== ChannelType.GuildText) return;
    const added = action === "addusermodal";
    const done: string[] = [];
    for (const id of ids) {
      try {
        if (added) {
          await channel.permissionOverwrites.edit(id, {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
          });
        } else {
          if (id === ticket.ownerId) continue;
          await channel.permissionOverwrites.delete(id);
        }
        done.push(id);
      } catch {
        // utente non valido o permessi insufficienti: si continua con gli altri
      }
    }
    if (done.length > 0) {
      await db.ticketEvent.create({
        data: {
          ticketId: ticket.id,
          type: added ? "AGGIUNTA UTENTE" : "RIMOZIONE UTENTE",
          actorId: interaction.user.id,
          actorTag: interaction.user.tag,
          detail: `${added ? "Aggiunti" : "Rimossi"}: ${done.map((id) => `<@${id}>`).join(", ")}`,
        },
      });
      await writeLog(interaction.client, {
        type: "TICKET",
        module: "tickets",
        action: added ? "Utente aggiunto al ticket" : "Utente rimosso dal ticket",
        description: `${interaction.user.tag} ha ${added ? "aggiunto" : "rimosso"} ${done.length} utente/i dal ticket ${ticketNumberLabel(
          ticket.number,
        )}: ${done.join(", ")}.`,
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        meta: { ticketId: ticket.id, users: done },
      });
      await channel.send({ content: `${added ? "Accesso concesso a" : "Accesso rimosso a"} ${done.map((id) => `<@${id}>`).join(", ")}.` }).catch(() => null);
    }
    await interaction.reply({
      content: done.length > 0 ? `Operazione completata su ${done.length} utente/i.` : errorText("Nessuna operazione eseguita."),
      ephemeral: true,
    });
  }
}

/** Aggiorna l'ultima attività del ticket a ogni messaggio nel canale. */
export async function noteTicketActivity(channelId: string): Promise<void> {
  await db.ticket
    .updateMany({ where: { channelId, status: { not: "CLOSED" } }, data: { lastActivityAt: new Date() } })
    .catch(() => null);
}

export async function listTicketCategoriesForMenu(): Promise<{ key: string; label: string }[]> {
  const categories = await listTicketCategories();
  return categories.map((category) => ({ key: category.key, label: category.label }));
}

export function ticketGuildOf(guild: Guild | null): Guild | null {
  return guild;
}

/** Presa in carico dal pannello web, sincronizzata con il canale Discord. */
export async function claimTicketFromPanel(client: Client, ticketId: string, actorTag: string): Promise<string> {
  const ticket = await db.ticket.findUnique({ where: { id: ticketId }, include: { category: true } });
  if (!ticket) throw new Error("Ticket non trovato");
  if (ticket.status === "CLOSED") throw new Error("Il ticket è chiuso");

  await db.ticket.update({
    where: { id: ticketId },
    data: { assignedToTag: actorTag, status: ticket.status === "OPEN" ? "IN_PROGRESS" : ticket.status },
  });
  await db.ticketEvent.create({
    data: { ticketId, type: "CLAIM", actorTag, detail: `Presa in carico da ${actorTag} (pannello web)` },
  });

  if (ticket.channelId) {
    const channel = await client.channels.fetch(ticket.channelId).catch(() => null);
    if (channel?.isTextBased() && !channel.isDMBased()) {
      await channel
        .send({
          embeds: [
            brandEmbed({
              title: `Ticket #${ticket.number} preso in carico`,
              description: `Operatore: **${actorTag}**`,
              color: ticket.category.color,
            }),
          ],
        })
        .catch(() => null);
    }
  }

  await writeLog(client, {
    type: "TICKET",
    module: "tickets",
    action: "Ticket preso in carico",
    description: `Ticket #${ticket.number} assegnato a ${actorTag} dal pannello web.`,
    actorTag,
    targetId: ticket.ownerId,
    targetTag: ticket.ownerTag,
    meta: { ticketId },
  });
  await updateTicketPanel(client, ticket.id);
  return `Ticket #${ticket.number} assegnato a ${actorTag}`;
}
