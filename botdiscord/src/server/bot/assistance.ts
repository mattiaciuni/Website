import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type GuildMember,
  type Message,
  type ModalSubmitInteraction,
  type TextChannel,
} from "discord.js";
import path from "node:path";
import type { AssistanceConfig, AssistanceRequest } from "@prisma/client";
import { db } from "../../lib/db";
import { notifyHub } from "./hub-notifications";
import { recordHubNotification } from "../hub-records";
import { json } from "../../lib/json";
import { brandEmbed, BRAND_COLOR } from "./embeds";
import { appendFooter, buttonRow, errorText, hasComponentCustomId, panel, separator, subtext, text, v2Message } from "./ui";
import { brandName } from "./config";
import { writeLog, withRetry } from "./logger";
import { lockPanelChannel } from "./channel-guard";

import {
  ASSISTANCE_DEFAULTS,
  DEFAULT_ASSISTANCE_QUESTIONS,
  type AssistanceQuestion,
  parseAssistanceQuestions,
} from "../../lib/assistance";

export { ASSISTANCE_DEFAULTS, DEFAULT_ASSISTANCE_QUESTIONS };
export type { AssistanceQuestion };

/** Configurazione del modulo con default ufficiali Riverside RP. */
export async function getAssistanceConfig(): Promise<AssistanceConfig> {
  const existing = await db.assistanceConfig.findUnique({ where: { id: "main" } });
  if (existing) return existing;
  return db.assistanceConfig.create({
    data: {
      id: "main",
      channelId: process.env.ASSISTANCE_CHANNEL_ID ?? ASSISTANCE_DEFAULTS.channelId,
      destinationChannelId: process.env.ASSISTANCE_DESTINATION_CHANNEL_ID ?? ASSISTANCE_DEFAULTS.destinationChannelId,
      staffRoleId: process.env.ASSISTANCE_STAFF_ROLE_ID ?? ASSISTANCE_DEFAULTS.staffRoleId,
      assistanceChannelIds: ASSISTANCE_DEFAULTS.assistanceChannelIds,
      calledChannelId: process.env.ASSISTANCE_CALLED_CHANNEL_ID ?? ASSISTANCE_DEFAULTS.calledChannelId,
      adminChannelId: process.env.ASSISTANCE_ADMIN_CHANNEL_ID ?? ASSISTANCE_DEFAULTS.adminChannelId,
      ownerChannelId: process.env.ASSISTANCE_OWNER_CHANNEL_ID ?? ASSISTANCE_DEFAULTS.ownerChannelId,
      adminRoleIds: ASSISTANCE_DEFAULTS.adminRoleIds,
      ownerRoleIds: ASSISTANCE_DEFAULTS.ownerRoleIds,
      baseRoleIds: ASSISTANCE_DEFAULTS.baseRoleIds,
      questions: json(DEFAULT_ASSISTANCE_QUESTIONS),
    },
  });
}

export function assistanceQuestions(config: AssistanceConfig): AssistanceQuestion[] {
  return parseAssistanceQuestions(config.questions);
}

function requestNumberLabel(number: number): string {
  return `#${String(number).padStart(4, "0")}`;
}

const STATUS_TEXT: Record<string, string> = {
  PENDING: "In attesa di presa in carico.",
  IN_PROGRESS: "In lavorazione.",
  WAITING_INFO: "In attesa di informazioni dal giocatore.",
  CLOSED: "Chiusa.",
};

function statusText(request: AssistanceRequest): string {
  const base = STATUS_TEXT[request.status] ?? request.status;
  if (request.status === "IN_PROGRESS" && request.staffTag) return `${base} Operatore: **${request.staffTag}**.`;
  if (request.status === "WAITING_INFO" && request.staffTag) return `${base} Operatore: **${request.staffTag}**.`;
  if (request.status === "CLOSED") {
    const closed = request.closedByTag ? ` Chiusa da **${request.closedByTag}**.` : "";
    const date = request.closedAt ? ` ${request.closedAt.toISOString().slice(0, 16).replace("T", " ")} UTC.` : "";
    return `${base}${closed}${date}`;
  }
  return base;
}

export function buildAssistanceEmbed(request: AssistanceRequest) {
  return brandEmbed({
    title: "RIVERSIDE RP | NUOVA RICHIESTA ASSISTENZA",
    color: request.status === "CLOSED" ? 0x8a8f98 : BRAND_COLOR,
    description: [
      `**Numero richiesta:** ${requestNumberLabel(request.number)}`,
      "",
      "**INFORMAZIONI PLAYER**",
      `Nome e Cognome RP: ${request.icName || "—"}`,
      `Nome Steam: ${request.steamName || "—"}`,
      `Discord: ${request.discordTag}`,
      `Discord ID: ${request.discordId}`,
      "",
      "**DETTAGLI ASSISTENZA**",
      `Motivo: ${request.reason || "—"}`,
      `Clip: ${request.hasClip ? "Sì" : "No"}`,
      "",
      "**STATO RICHIESTA**",
      statusText(request),
    ].join("\n"),
    footer: `${brandName()} • Assistenza ${requestNumberLabel(request.number)}`,
  });
}

function assistanceButtons(request: AssistanceRequest) {
  const closed = request.status === "CLOSED";
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`assistance:claim:${request.id}`)
        .setLabel("PRENDI IN CARICO")
        .setEmoji("🛠️")
        .setStyle(ButtonStyle.Success)
        .setDisabled(closed),
      new ButtonBuilder()
        .setCustomId(`assistance:info:${request.id}`)
        .setLabel("RICHIEDI INFORMAZIONI")
        .setEmoji("✉️")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(closed),
      new ButtonBuilder()
        .setCustomId(`assistance:close:${request.id}`)
        .setLabel("CHIUDI RICHIESTA")
        .setEmoji("🔒")
        .setStyle(ButtonStyle.Danger)
        .setDisabled(closed),
    ),
  ];
}

function operatorRoleIds(config: AssistanceConfig): string[] {
  return [...new Set([config.staffRoleId, ...config.staffRoleIds].filter((id): id is string => Boolean(id)))];
}

function isAuthorizedOperator(member: GuildMember | null, config: AssistanceConfig): boolean {
  if (!member) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  return operatorRoleIds(config).some((roleId) => member.roles.cache.has(roleId));
}

async function replyEphemeral(
  interaction: ButtonInteraction | ModalSubmitInteraction,
  content: string,
): Promise<void> {
  if (interaction.replied || interaction.deferred) {
    await interaction.editReply({ content }).catch(() => null);
  } else {
    await interaction.reply({ content, ephemeral: true }).catch(() => null);
  }
}

/** Pubblica il messaggio permanente con il pulsante del modulo assistenza. */
export async function postAssistancePanel(client: Client, channelId?: string): Promise<string> {
  const config = await getAssistanceConfig();
  const targetId = channelId || config.channelId;
  if (!targetId) throw new Error("Canale di apertura del modulo non configurato.");
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const channel = await guild.channels.fetch(targetId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error(`Canale ${targetId} non valido o non testuale`);
  }

  const me = guild.members.me ?? (await guild.members.fetch(client.user?.id ?? ""));
  const permissions = (channel as TextChannel).permissionsFor(me);
  const required: [bigint, string][] = [
    [PermissionFlagsBits.ViewChannel, "Visualizzare il canale"],
    [PermissionFlagsBits.SendMessages, "Inviare messaggi"],
    [PermissionFlagsBits.EmbedLinks, "Inserire embed"],
  ];
  const missing = required.filter(([flag]) => !permissions?.has(flag)).map(([, label]) => label);
  if (missing.length > 0) {
    throw new Error(`Permessi mancanti nel canale #${(channel as TextChannel).name}: ${missing.join(", ")}`);
  }

  const banner = path.join(process.cwd(), "public", "panels", "modulo-assistenza.png");
  const container = panel({
    title: config.title || "MODULO ASSISTENZA",
    description: config.description,
    imageUrl: "attachment://modulo-assistenza.png",
    imageFirst: true,
    accentColor: null,
  });
  container.addTextDisplayComponents(subtext(brandName()));
  container.addSeparatorComponents(separator());
  container.addTextDisplayComponents(
    text(
      [
        "### Come funziona",
        "**1.** Premi **RICHIEDI ASSISTENZA**.",
        "**2.** Compila il modulo: il tuo Discord ID viene rilevato automaticamente.",
        "**3.** La richiesta arriva allo staff e ricevi una conferma in privato.",
      ].join("\n"),
    ),
  );
  container.addActionRowComponents(
    buttonRow(
      new ButtonBuilder()
        .setCustomId("assistance:open")
        .setLabel(config.buttonLabel || "RICHIEDI ASSISTENZA")
        .setEmoji("🎫")
        .setStyle(ButtonStyle.Primary),
    ),
  );

  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(banner, { name: "modulo-assistenza.png" })],
  };

  // Riusa il pannello esistente (edit sul posto) ed elimina eventuali duplicati.
  let target: Message | null = null;
  if (config.panelMessageId) {
    target = await (channel as TextChannel).messages.fetch(config.panelMessageId).catch(() => null);
  }
  if (!target) {
    const history = await (channel as TextChannel).messages.fetch({ limit: 50 }).catch(() => null);
    for (const message of history?.values() ?? []) {
      if (message.author.id !== client.user?.id) continue;
      if (!hasComponentCustomId(message.components, "assistance:open")) continue;
      if (!target) {
        target = message;
        continue;
      }
      await message.delete().catch(() => null);
    }
  }

  // Un pannello legacy (embed) non può essere convertito in Components V2 via edit.
  const reuse = target && target.flags.has(MessageFlags.IsComponentsV2) ? target : null;
  if (target && !reuse) {
    await target.delete().catch(() => null);
  }
  const sent = reuse
    ? await reuse.edit(payload)
    : await withRetry(() => (channel as TextChannel).send(payload), {
        label: "pannello assistenza",
        attempts: 3,
      });
  await sent.pin().catch(() => null);

  // Canale in sola lettura: solo il bot può scrivere (i messaggi utente vengono rimossi).
  await lockPanelChannel(channel as TextChannel).catch((error) => {
    console.error("[assistance] blocco canale pannello fallito", error);
  });
  const ticketSettings = (await db.moduleConfig.findUnique({ where: { key: "tickets" } }))?.settings as
    | Record<string, unknown>
    | null;
  const locked = new Set<string>(
    Array.isArray(ticketSettings?.lockedChannelIds)
      ? (ticketSettings.lockedChannelIds as unknown[]).filter(
          (id): id is string => typeof id === "string" && id.length > 0,
        )
      : [],
  );
  locked.add(channel.id);
  await db.moduleConfig.upsert({
    where: { key: "tickets" },
    create: { key: "tickets", enabled: true, settings: { lockedChannelIds: [...locked] } },
    update: { settings: { ...(ticketSettings ?? {}), lockedChannelIds: [...locked] } },
  });

  await db.assistanceConfig.update({
    where: { id: "main" },
    data: { channelId: targetId, panelMessageId: sent.id },
  });
  await writeLog(client, {
    type: "SYSTEM",
    module: "assistance",
    action: "Pannello assistenza pubblicato",
    description: `Messaggio del modulo assistenza inviato in #${(channel as TextChannel).name} (${channel.id}).`,
    meta: { channelId: targetId, messageId: sent.id },
  });
  return `Pannello assistenza pubblicato in #${(channel as TextChannel).name} (ID ${sent.id})`;
}

/** Click su RICHIEDI ASSISTENZA: apre il modal con le domande configurate. */
export async function handleAssistanceOpen(interaction: ButtonInteraction): Promise<void> {
  const config = await getAssistanceConfig();
  if (!config.enabled) {
    await interaction.reply({ content: errorText("Il modulo assistenza è momentaneamente disattivato."), ephemeral: true });
    return;
  }
  const questions = assistanceQuestions(config);
  const modal = new ModalBuilder()
    .setCustomId("assistance:submit")
    .setTitle((config.title || "MODULO ASSISTENZA").slice(0, 45));
  for (const question of questions) {
    const input = new TextInputBuilder()
      .setCustomId(`f_${question.key}`.slice(0, 100))
      .setLabel(question.label.slice(0, 45))
      .setStyle(question.style === "long" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(question.required)
      .setMaxLength(question.maxLength);
    if (question.placeholder) input.setPlaceholder(question.placeholder.slice(0, 100));
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  }
  await interaction.showModal(modal);
}

/** Interpreta il campo Clip in modo tollerante: non blocca mai l'invio. */
export function parseClip(value: string | null | undefined): boolean {
  if (!value) return false;
  const text = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!text) return false;
  if (/\b(no|non|senza|assente|nessuna|niente|n)\b/.test(text)) return false;
  if (/\b(si|s|yes|y|true|presente|ho|clip|video|registrazione)\b/.test(text)) return true;
  // Qualsiasi altra risposta non negativa viene considerata affermativa.
  return !text.startsWith("n");
}

/** Lettura di una risposta indipendente da maiuscole/minuscole o rinomine. */
function answerValue(answers: Record<string, string>, ...names: string[]): string {
  for (const name of names) {
    if (answers[name] !== undefined) return answers[name];
    const match = Object.entries(answers).find(([key]) => key.toLowerCase() === name.toLowerCase());
    if (match) return match[1];
  }
  return "";
}

/** Trova la risposta Clip anche se la domanda è stata rinominata nel pannello. */
function clipAnswer(questions: AssistanceQuestion[], answers: Record<string, string>): string {
  const direct = answerValue(answers, "hasClip", "clip");
  if (direct) return direct;
  const question = questions.find((item) => {
    const normalized = `${item.key} ${item.label}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return normalized.includes("clip");
  });
  return question ? answers[question.key] ?? "" : "";
}

/** Sblocca i canali assistenza per chi ha appena completato il modulo. */
export async function grantAssistanceChannelsForMember(
  client: Client,
  member: GuildMember,
  label: string,
): Promise<string[]> {
  const config = await getAssistanceConfig();
  const granted: string[] = [];
  for (const channelId of config.assistanceChannelIds) {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.isDMBased() || !("permissionOverwrites" in channel)) continue;
    try {
      await channel.permissionOverwrites.edit(
        member.id,
        { ViewChannel: true, SendMessages: true, ReadMessageHistory: true },
        { reason: `Modulo assistenza completato (${label})` },
      );
      granted.push(channelId);
    } catch (error) {
      await writeLog(client, {
        type: "SYSTEM",
        module: "assistance",
        action: "Sblocco canale assistenza fallito",
        description: `Canale ${channelId} non sbloccato per ${member.user.tag}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        outcome: "ERROR",
        targetId: member.id,
        targetTag: member.user.tag,
        meta: { channelId },
      });
    }
  }
  if (granted.length > 0) {
    await writeLog(client, {
      type: "USER",
      module: "assistance",
      action: "Canali assistenza sbloccati",
      description: `${member.user.tag} ha completato il modulo: accesso a ${granted.length} canali assistenza (${granted.join(", ")}).`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { granted },
    });
  }
  return granted;
}

/** Ri-blocca i canali assistenza quando non ci sono più richieste aperte per l'utente. */
export async function revokeAssistanceChannelsForMember(
  client: Client,
  discordId: string,
  actorTag: string,
): Promise<string[]> {
  const openRequests = await db.assistanceRequest.count({
    where: { discordId, status: { not: "CLOSED" } },
  });
  if (openRequests > 0) return [];

  const config = await getAssistanceConfig();
  const removed: string[] = [];
  for (const channelId of config.assistanceChannelIds) {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.isDMBased() || !("permissionOverwrites" in channel)) continue;
    try {
      await channel.permissionOverwrites.delete(discordId, `Richiesta assistenza chiusa (${actorTag})`);
      removed.push(channelId);
    } catch (error) {
      await writeLog(client, {
        type: "SYSTEM",
        module: "assistance",
        action: "Riblocco canale assistenza fallito",
        description: `Canale ${channelId} non ri-bloccato per ${discordId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        outcome: "ERROR",
        targetId: discordId,
        meta: { channelId },
      });
    }
  }
  if (removed.length > 0) {
    await writeLog(client, {
      type: "USER",
      module: "assistance",
      action: "Canali assistenza ri-bloccati",
      description: `Richiesta chiusa: accesso ai canali assistenza revocato a ${discordId} (${removed.join(", ")}).`,
      actorTag,
      targetId: discordId,
      meta: { removed },
    });
  }
  return removed;
}

/** Chiamata dello staff: abilita il canale CHIAMATI a un singolo utente. */
export async function callUserToAssistance(
  client: Client,
  input: { discordId: string; reason?: string; note?: string },
  actorTag: string,
): Promise<string> {
  const config = await getAssistanceConfig();
  if (!config.calledChannelId) throw new Error("Canale CHIAMATI non configurato.");
  if (!/^\d{15,25}$/.test(input.discordId)) throw new Error("Discord ID non valido.");
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const member = await guild.members.fetch(input.discordId).catch(() => null);
  if (!member) throw new Error(`Utente ${input.discordId} non presente nel server.`);
  const channel = await guild.channels.fetch(config.calledChannelId).catch(() => null);
  if (!channel || channel.isDMBased() || !("permissionOverwrites" in channel)) {
    throw new Error("Canale CHIAMATI non accessibile dal bot.");
  }

  const reason = input.reason === "IN_GAME" ? "IN_GAME" : "DISCORD";
  await channel.permissionOverwrites.edit(
    member.id,
    { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, ...(channel.isVoiceBased() ? { Connect: true } : {}) },
    { reason: `Chiamato dallo staff (${reason})` },
  );

  const existing = await db.assistanceAccess.findFirst({
    where: { discordId: member.id, channelId: channel.id, active: true },
  });
  const access = existing
    ? await db.assistanceAccess.update({
      where: { id: existing.id },
      data: { reason, note: input.note ?? existing.note, grantedByTag: actorTag },
    })
    : await db.assistanceAccess.create({
      data: {
        discordId: member.id,
        discordTag: member.user.tag,
        channelId: channel.id,
        reason,
        note: input.note ?? null,
        grantedByTag: actorTag,
      },
    });

  await writeLog(client, {
    type: "USER",
    module: "assistance",
    action: "Utente chiamato dallo staff",
    description: `${member.user.tag} è stato aggiunto al canale CHIAMATI dallo staff da ${actorTag} (${
      reason === "IN_GAME" ? "chiamato in gioco" : "taggato su Discord"
    }).`,
    actorTag,
    targetId: member.id,
    targetTag: member.user.tag,
    meta: { channelId: channel.id, reason, note: input.note ?? null },
  });

  await notifyHub(client, {
    eventKey: `assistance.call:${access.id}`, discordId: member.id,
    title: "SEI STATO CONVOCATO DALLO STAFF",
    body: `Responsabile: ${actorTag}\nCanale: <#${channel.id}>${input.note ? `\nMotivazione: ${input.note}` : ""}`,
  }).catch((error) => console.error("[hub] notifica convocazione", error));

  return `${member.user.tag} aggiunto al canale CHIAMATI`;
}

/** Revoca dell'accesso al canale CHIAMATI. */
export async function revokeCalledAccess(
  client: Client,
  accessId: string,
  actorTag: string,
): Promise<string> {
  const access = await db.assistanceAccess.findUnique({ where: { id: accessId } });
  if (!access) throw new Error("Accesso CHIAMATI non trovato.");
  if (!access.active) return "Accesso già revocato";
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const channel = await guild.channels.fetch(access.channelId).catch(() => null);
  if (channel && !channel.isDMBased() && "permissionOverwrites" in channel) {
    await channel.permissionOverwrites.delete(access.discordId, `Revoca chiamata da ${actorTag}`).catch(() => null);
  }
  await db.assistanceAccess.update({
    where: { id: access.id },
    data: { active: false, revokedAt: new Date(), revokedByTag: actorTag },
  });
  await writeLog(client, {
    type: "USER",
    module: "assistance",
    action: "Accesso CHIAMATI revocato",
    description: `Accesso al canale CHIAMATI revocato a ${access.discordTag ?? access.discordId} da ${actorTag}.`,
    actorTag,
    targetId: access.discordId,
    targetTag: access.discordTag ?? access.discordId,
    meta: { accessId: access.id },
  });
  return `Accesso CHIAMATI revocato a ${access.discordTag ?? access.discordId}`;
}

/** Applica i permessi dei canali CHIAMATI, assistenza, Admin e Owner. */
export async function syncAssistanceChannels(client: Client, actorTag = "Pannello"): Promise<string> {
  const config = await getAssistanceConfig();
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const botId = client.user?.id ?? guild.members.me?.id ?? "";
  const staffRoles = operatorRoleIds(config);
  const applied: string[] = [];
  const missing: string[] = [];

  const ensure = async (channelId: string, roleIds: string[], lockBaseRoles: boolean) => {
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.isDMBased() || !("permissionOverwrites" in channel)) {
      missing.push(channelId);
      return;
    }
    await channel.permissionOverwrites
      .edit(guild.roles.everyone.id, { ViewChannel: false }, { reason: `Permessi assistenza (${actorTag})` })
      .catch(() => null);
    if (lockBaseRoles) {
      for (const roleId of config.baseRoleIds) {
        await channel.permissionOverwrites
          .edit(roleId, { ViewChannel: false }, { reason: `Canale solo su chiamata (${actorTag})` })
          .catch(() => null);
      }
    }
    for (const roleId of roleIds) {
      await channel.permissionOverwrites
        .edit(
          roleId,
          { ViewChannel: true, SendMessages: true, ReadMessageHistory: true },
          { reason: `Permessi assistenza (${actorTag})` },
        )
        .catch(() => null);
    }
    if (botId) {
      await channel.permissionOverwrites
        .edit(
          botId,
          {
            ViewChannel: true,
            SendMessages: true,
            ReadMessageHistory: true,
            EmbedLinks: true,
            ManageChannels: true,
          },
          { reason: `Permessi assistenza (${actorTag})` },
        )
        .catch(() => null);
    }
    applied.push(channelId);
  };

  for (const channelId of config.assistanceChannelIds) {
    // Visibili solo allo staff e a chi completa il modulo (accesso per utente).
    await ensure(channelId, staffRoles, true);
  }
  if (config.calledChannelId) await ensure(config.calledChannelId, staffRoles, true);
  if (config.adminChannelId) await ensure(config.adminChannelId, config.adminRoleIds, true);
  if (config.ownerChannelId) await ensure(config.ownerChannelId, config.ownerRoleIds, true);

  await writeLog(client, {
    type: "STAFF",
    module: "assistance",
    action: "Permessi canali assistenza applicati",
    description: `Permessi applicati a ${applied.length} canali.${missing.length ? ` Non trovati: ${missing.join(", ")}.` : ""}`,
    actorTag,
    meta: { applied, missing, adminRoleIds: config.adminRoleIds, ownerRoleIds: config.ownerRoleIds },
  });
  if (missing.length > 0) throw new Error(`Canali non trovati o non gestibili: ${missing.join(", ")}`);
  return `Permessi applicati a ${applied.length} canali assistenza`;
}

async function ensureSupportCategory(staffRoleId: string | null) {
  const supportChannelId = process.env.TICKET_SUPPORT_CATEGORY_ID ?? "1579487313103290419";
  const existing = await db.ticketCategory.findUnique({ where: { key: ASSISTANCE_DEFAULTS.supportCategoryKey } });
  if (existing) {
    // Categoria tecnica del modulo assistenza: non deve comparire nel menu ticket
    // (il pannello usa la categoria "Ticket Generale"), ma serve un canale padre valido.
    const patch: { parentChannelId?: string; supportRoleIds?: string[]; enabled?: boolean } = {};
    if (!existing.parentChannelId) patch.parentChannelId = supportChannelId;
    if (existing.supportRoleIds.length === 0 && staffRoleId) patch.supportRoleIds = [staffRoleId];
    if (existing.enabled) patch.enabled = false;
    if (Object.keys(patch).length === 0) return existing;
    return db.ticketCategory.update({ where: { id: existing.id }, data: patch });
  }
  return db.ticketCategory.create({
    data: {
      key: ASSISTANCE_DEFAULTS.supportCategoryKey,
      label: "SUPPORTO",
      description: "Richieste inviate dal modulo assistenza Discord.",
      moduleKey: "support",
      position: 1,
      enabled: false,
      parentChannelId: supportChannelId,
      supportRoleIds: staffRoleId ? [staffRoleId] : [],
      staffRoleIds: [],
      formFields: json([]),
      reasons: json([]),
    },
  });
}

async function nextAssistanceNumber(): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key: "assistance" },
    create: { key: "assistance", value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

async function nextTicketNumber(): Promise<number> {
  const counter = await db.counter.upsert({
    where: { key: "ticket" },
    create: { key: "ticket", value: 1 },
    update: { value: { increment: 1 } },
  });
  return counter.value;
}

/** Invia (o reinvia) la richiesta nel canale di destinazione con la menzione staff. */
export async function deliverAssistanceRequest(
  client: Client,
  requestId: string,
  actorTag = "Bot",
): Promise<string> {
  const config = await getAssistanceConfig();
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta di assistenza non trovata.");
  const destinationId = config.destinationChannelId;
  if (!destinationId) throw new Error("Canale di destinazione non configurato.");

  const channel = await client.channels.fetch(destinationId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) {
    const message = `Canale di destinazione ${destinationId} non valido o non accessibile.`;
    await db.assistanceRequest.update({
      where: { id: request.id },
      data: { delivered: false, deliveryError: message, channelId: destinationId },
    });
    await writeLog(client, {
      type: "SYSTEM",
      module: "assistance",
      action: "Errore invio richiesta assistenza",
      description: `Richiesta ${requestNumberLabel(request.number)} non consegnata: ${message}`,
      outcome: "ERROR",
      targetId: request.discordId,
      targetTag: request.discordTag,
      meta: { requestId: request.id },
    });
    throw new Error(message);
  }

  const roleId = config.staffRoleId;
  const content = `${roleId ? `<@&${roleId}>` : ""} Nuova richiesta di assistenza da **${request.discordTag}**.`.trim();

  try {
    const sent = await withRetry(
      () =>
        (channel as TextChannel).send({
          content,
          embeds: [buildAssistanceEmbed(request)],
          components: assistanceButtons(request),
          allowedMentions: { parse: [], roles: roleId ? [roleId] : [] },
        }),
      { label: "invio richiesta assistenza", attempts: 3 },
    );

    const updated = await db.assistanceRequest.update({
      where: { id: request.id },
      data: {
        delivered: true,
        deliveryError: null,
        messageId: sent.id,
        channelId: channel.id,
      },
    });
    await writeLog(client, {
      type: "TICKET",
      module: "assistance",
      action: "Richiesta assistenza inviata",
      description: `Richiesta ${requestNumberLabel(request.number)} di ${request.discordTag} pubblicata in #${
        (channel as TextChannel).name
      }${roleId ? ` con menzione del ruolo ${roleId}` : ""}.`,
      actorTag,
      targetId: request.discordId,
      targetTag: request.discordTag,
      meta: { requestId: request.id, messageId: sent.id, channelId: channel.id, staffRoleId: roleId },
    });
    return `Richiesta ${requestNumberLabel(updated.number)} consegnata in #${
      (channel as TextChannel).name
    } (ID ${sent.id})`;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.assistanceRequest.update({
      where: { id: request.id },
      data: { delivered: false, deliveryError: message, channelId: destinationId },
    });
    await writeLog(client, {
      type: "SYSTEM",
      module: "assistance",
      action: "Errore invio richiesta assistenza",
      description: `Richiesta ${requestNumberLabel(request.number)} non consegnata: ${message}`,
      outcome: "ERROR",
      targetId: request.discordId,
      targetTag: request.discordTag,
      meta: { requestId: request.id },
    });
    throw error;
  }
}

/** Invio del modal: validazione, deduplica, salvataggio, ticket SUPPORTO, consegna e DM. */
export async function handleAssistanceModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const config = await getAssistanceConfig();
  if (!config.enabled) {
    await interaction.reply({ content: errorText("Il modulo assistenza è momentaneamente disattivato."), ephemeral: true });
    return;
  }
  if (!interaction.guild) {
    await interaction.reply({ content: errorText("Il modulo è disponibile solo nel server."), ephemeral: true });
    return;
  }

  const questions = assistanceQuestions(config);
  const answers: Record<string, string> = {};
  const missing: string[] = [];
  for (const question of questions) {
    let value = "";
    try {
      value = interaction.fields.getTextInputValue(`f_${question.key}`.slice(0, 100)).trim();
    } catch {
      // Campo rimosso o rinominato mentre il modal era aperto: non bloccare l'invio.
      value = "";
    }
    if (question.required && !value) missing.push(question.label);
    answers[question.key] = value;
  }
  if (missing.length > 0) {
    await interaction.reply({ content: errorText(`Campi obbligatori mancanti: ${missing.join(", ")}.`), ephemeral: true });
    return;
  }

  // Il campo Clip non blocca mai l'invio: qualunque risposta viene interpretata.
  const clip = parseClip(clipAnswer(questions, answers));

  const icName = answerValue(answers, "icName", "nomecognomeRP", "nomeCognomeRP");
  const steamName = answerValue(answers, "steamName", "nomeSteam");
  const reason = answerValue(answers, "reason", "motivo");
  if (!reason) {
    await interaction.reply({ content: errorText("Il campo Motivo è obbligatorio."), ephemeral: true });
    return;
  }

  // Deduplica: lo stesso utente con lo stesso motivo entro 10 minuti non crea un doppione.
  const duplicate = await db.assistanceRequest.findFirst({
    where: {
      discordId: interaction.user.id,
      reason,
      status: { not: "CLOSED" },
      createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) },
    },
    orderBy: { createdAt: "desc" },
  });
  if (duplicate) {
    await interaction.reply({
      content: errorText(`Hai già inviato questa richiesta: ${requestNumberLabel(duplicate.number)}. Attendi la risposta dello staff.`),
      ephemeral: true,
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "assistance",
      action: "Richiesta duplicata ignorata",
      description: `${interaction.user.tag} ha reinviato lo stesso modulo della richiesta ${requestNumberLabel(
        duplicate.number,
      )}: nessun nuovo ticket creato.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      meta: { requestId: duplicate.id },
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const category = await ensureSupportCategory(config.staffRoleId);
  const number = await nextAssistanceNumber();
  const ticketNumber = await nextTicketNumber();
  const ticket = await db.ticket.create({
    data: {
      number: ticketNumber,
      categoryId: category.id,
      ownerId: interaction.user.id,
      ownerTag: interaction.user.tag,
      status: "OPEN",
      reason: [icName, steamName].filter(Boolean).join(" — ") || `Assistenza ${requestNumberLabel(number)}`,
      formData: json({ answers, assistance: requestNumberLabel(number) }),
    },
  });

  const request = await db.assistanceRequest.create({
    data: {
      number,
      discordId: interaction.user.id,
      discordTag: interaction.user.tag,
      discordName: interaction.user.username,
      icName,
      steamName,
      reason,
      hasClip: clip,
      answers: json(answers),
      ticketId: ticket.id,
    },
  });

  await db.assistanceEvent.create({
    data: {
      requestId: request.id,
      type: "APERTURA",
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      detail: `Modulo inviato e validato (ticket SUPPORTO #${String(ticket.number).padStart(4, "0")}).`,
    },
  });
  await writeLog(interaction.client, {
    type: "TICKET",
    module: "assistance",
    action: "Modulo assistenza inviato",
    description: `Richiesta ${requestNumberLabel(number)} aperta da ${interaction.user.tag} (Discord ID ${interaction.user.id}). Ticket SUPPORTO #${String(
      ticket.number,
    ).padStart(4, "0")} creato.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: interaction.user.id,
    targetTag: interaction.user.tag,
    meta: { requestId: request.id, ticketId: ticket.id, answers },
  });

  // Completamento del modulo: sblocca i canali assistenza per il giocatore.
  const requestMember = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  const unlocked = requestMember
    ? await grantAssistanceChannelsForMember(
        interaction.client,
        requestMember,
        `${requestNumberLabel(number)} · ${interaction.user.tag}`,
      )
    : [];

  let delivered = true;
  try {
    await deliverAssistanceRequest(interaction.client, request.id, interaction.user.tag);
  } catch (error) {
    delivered = false;
    console.error("[assistance] invio fallito", error);
  }

  const confirmation = delivered
    ? `${config.confirmationMessage}\n\n**Numero richiesta:** ${requestNumberLabel(number)}`
    : `La tua richiesta **${requestNumberLabel(
        number,
      )}** è stata registrata ma il canale staff non è raggiungibile in questo momento. Lo staff la vedrà appena possibile.\n\n**Numero richiesta:** ${requestNumberLabel(
        number,
      )}`;

  const confirmationContainer = panel({
    title: "Richiesta assistenza ricevuta",
    description: confirmation,
  });
  confirmationContainer.addSeparatorComponents(separator());
  confirmationContainer.addTextDisplayComponents(
    text(
      `**Motivo**\n${reason.slice(0, 1024) || "—"}\n\n**Stato**\n${
        delivered ? "In attesa di presa in carico." : "In coda di consegna."
      }`,
    ),
  );
  appendFooter(confirmationContainer, brandName());

  await interaction.user.send(v2Message(confirmationContainer)).catch(() => null);
  await recordHubNotification({
    eventKey: `assistance.open:${request.id}`, discordId: interaction.user.id, ticketId: ticket.id,
    title: `Richiesta ${requestNumberLabel(number)} registrata`,
    body: delivered ? "La richiesta di assistenza è stata inviata allo staff." : "La richiesta è registrata e in coda di consegna.",
  }).catch((error) => console.error("[hub] notifica apertura assistenza", error));

  const unlockNote = unlocked.length > 0 ? ` Canali assistenza sbloccati: ${unlocked.map((id) => `<#${id}>`).join(", ")}.` : "";
  await interaction.editReply({
    content: delivered
      ? `Richiesta inviata allo staff. Numero: **${requestNumberLabel(number)}**. Trovi la conferma anche nei tuoi DM.${unlockNote}`
      : errorText(`Richiesta registrata con numero ${requestNumberLabel(number)}. La consegna al canale staff verrà ritentata dal pannello.${unlockNote}`),
  });
}

async function refreshAssistanceMessage(client: Client, request: AssistanceRequest): Promise<void> {
  if (!request.messageId || !request.channelId) return;
  const channel = await client.channels.fetch(request.channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return;
  const message = await (channel as TextChannel).messages.fetch(request.messageId).catch(() => null);
  if (!message) return;
  await message
    .edit({
      embeds: [buildAssistanceEmbed(request)],
      components: assistanceButtons(request),
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
}

/** Pulsanti PRENDI IN CARICO / RICHIEDI INFORMAZIONI / CHIUDI RICHIESTA. */
export async function handleAssistanceButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const requestId = parts[2] ?? "";
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    await interaction.reply({ content: errorText("Richiesta di assistenza non trovata."), ephemeral: true });
    return;
  }
  const config = await getAssistanceConfig();
  const member = interaction.guild
    ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
    : null;
  if (!isAuthorizedOperator(member, config)) {
    await interaction.reply({
      content: errorText("Non hai il ruolo autorizzato per gestire le richieste di assistenza."),
      ephemeral: true,
    });
    return;
  }
  if (request.status === "CLOSED") {
    await interaction.reply({ content: errorText("La richiesta è già chiusa."), ephemeral: true });
    return;
  }

  if (action === "claim") {
    if (request.staffId && request.staffId !== interaction.user.id) {
      await interaction.reply({
        content: errorText(`La richiesta è già in carico a ${request.staffTag ?? "un altro operatore"}.`),
        ephemeral: true,
      });
      return;
    }
    const updated = await db.assistanceRequest.update({
      where: { id: request.id },
      data: { status: "IN_PROGRESS", staffId: interaction.user.id, staffTag: interaction.user.tag },
    });
    if (request.ticketId) {
      await db.ticket
        .update({
          where: { id: request.ticketId },
          data: {
            status: "IN_PROGRESS",
            assignedToId: interaction.user.id,
            assignedToTag: interaction.user.tag,
            lastActivityAt: new Date(),
          },
        })
        .catch(() => null);
      await db.ticketEvent
        .create({
          data: {
            ticketId: request.ticketId,
            type: "CLAIM",
            actorId: interaction.user.id,
            actorTag: interaction.user.tag,
            detail: `Presa in carico della richiesta ${requestNumberLabel(request.number)}.`,
          },
        })
        .catch(() => null);
    }
    await db.assistanceEvent.create({
      data: {
        requestId: request.id,
        type: "PRESA_IN_CARICO",
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        detail: `Presa in carico da ${interaction.user.tag}.`,
      },
    });
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "assistance",
      action: "Richiesta assistenza presa in carico",
      description: `${interaction.user.tag} ha preso in carico la richiesta ${requestNumberLabel(request.number)}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      targetId: request.discordId,
      targetTag: request.discordTag,
      meta: { requestId: request.id, ticketId: request.ticketId },
    });
    await refreshAssistanceMessage(interaction.client, updated);
    await interaction.reply({ content: `Richiesta ${requestNumberLabel(request.number)} presa in carico.`, ephemeral: true });
    return;
  }

  if (action === "info") {
    const modal = new ModalBuilder()
      .setCustomId(`assistance:infomodal:${request.id}`)
      .setTitle("Richiedi informazioni");
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("note")
          .setLabel("Nota per il giocatore")
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(true)
          .setMaxLength(1000),
      ),
    );
    await interaction.showModal(modal);
    return;
  }

  if (action === "close") {
    const modal = new ModalBuilder()
      .setCustomId(`assistance:closemodal:${request.id}`)
      .setTitle("Conferma chiusura richiesta");
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId("reason")
          .setLabel("Motivo di chiusura (facoltativo)")
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setMaxLength(300),
      ),
    );
    await interaction.showModal(modal);
  }
}

/** Invio della nota di richiesta informazioni o conferma chiusura. */
export async function handleAssistanceModalSubmitById(interaction: ModalSubmitInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const requestId = parts[2] ?? "";
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    await interaction.reply({ content: errorText("Richiesta di assistenza non trovata."), ephemeral: true });
    return;
  }
  const config = await getAssistanceConfig();
  const member = interaction.guild
    ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
    : null;
  if (!isAuthorizedOperator(member, config)) {
    await interaction.reply({
      content: errorText("Non hai il ruolo autorizzato per gestire le richieste di assistenza."),
      ephemeral: true,
    });
    return;
  }
  if (request.status === "CLOSED") {
    await interaction.reply({ content: errorText("La richiesta è già chiusa."), ephemeral: true });
    return;
  }

  if (action === "infomodal") {
    const note = interaction.fields.getTextInputValue("note").trim();
    if (!note) {
      await interaction.reply({ content: errorText("La nota è obbligatoria."), ephemeral: true });
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    const updated = await db.assistanceRequest.update({
      where: { id: request.id },
      data: {
        status: "WAITING_INFO",
        staffId: request.staffId ?? interaction.user.id,
        staffTag: request.staffTag ?? interaction.user.tag,
      },
    });
    await db.assistanceEvent.create({
      data: {
        requestId: request.id,
        type: "RICHIESTA_INFORMAZIONI",
        actorId: interaction.user.id,
        actorTag: interaction.user.tag,
        detail: note,
      },
    });
    if (request.ticketId) {
      await db.ticket
        .update({ where: { id: request.ticketId }, data: { status: "WAITING_USER", lastActivityAt: new Date() } })
        .catch(() => null);
      await db.ticketEvent
        .create({
          data: {
            ticketId: request.ticketId,
            type: "RICHIESTA INFORMAZIONI",
            actorId: interaction.user.id,
            actorTag: interaction.user.tag,
            detail: note,
          },
        })
        .catch(() => null);
    }
    const user = await interaction.client.users.fetch(request.discordId).catch(() => null);
    const dmSent = user
      ? await user
          .send(
            v2Message(
              appendFooter(
                panel({
                  title: `Richiesta ${requestNumberLabel(request.number)} · informazioni richieste`,
                  description: `${note}\n\nRispondi aprendo una nuova richiesta di assistenza citando il numero **${requestNumberLabel(
                    request.number,
                  )}**.`,
                }),
                brandName(),
              ),
            ),
          )
          .then(() => true)
          .catch(() => false)
      : false;
    await writeLog(interaction.client, {
      type: "TICKET",
      module: "assistance",
      action: "Informazioni richieste al giocatore",
      description: `${interaction.user.tag} ha richiesto informazioni per la richiesta ${requestNumberLabel(
        request.number,
      )}. DM ${dmSent ? "inviato" : "non recapitato"}.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      targetId: request.discordId,
      targetTag: request.discordTag,
      meta: { requestId: request.id, note, dmSent },
    });
    await refreshAssistanceMessage(interaction.client, updated);
    await interaction.editReply({
      content: dmSent ? "Nota inviata al giocatore in privato." : errorText("Nota registrata, ma il DM al giocatore non è stato recapitato."),
    });
    return;
  }

  if (action === "closemodal") {
    const reason = interaction.fields.getTextInputValue("reason").trim();
    await interaction.deferReply({ ephemeral: true });
    const closed = await closeAssistanceRequest(
      interaction.client,
      request.id,
      interaction.user.id,
      interaction.user.tag,
      reason || null,
    );
    await interaction.editReply({ content: closed });
  }
}

/** Chiusura condivisa tra pulsante Discord e pannello web. */
export async function closeAssistanceRequest(
  client: Client,
  requestId: string,
  actorId: string | null,
  actorTag: string,
  reason: string | null,
): Promise<string> {
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta di assistenza non trovata.");
  if (request.status === "CLOSED") return "La richiesta è già chiusa.";

  const updated = await db.assistanceRequest.update({
    where: { id: request.id },
    data: {
      status: "CLOSED",
      closedAt: new Date(),
      closedById: actorId,
      closedByTag: actorTag,
      staffId: request.staffId ?? actorId,
      staffTag: request.staffTag ?? actorTag,
    },
  });
  await db.assistanceEvent.create({
    data: {
      requestId: request.id,
      type: "CHIUSURA",
      actorId,
      actorTag,
      detail: reason ? `Chiusa da ${actorTag}: ${reason}` : `Chiusa da ${actorTag}.`,
    },
  });
  if (request.ticketId) {
    await db.ticket
      .update({
        where: { id: request.ticketId },
        data: {
          status: "CLOSED",
          closedAt: new Date(),
          closedById: actorId,
          assignedToId: request.staffId ?? actorId,
          assignedToTag: request.staffTag ?? actorTag,
          lastActivityAt: new Date(),
        },
      })
      .catch(() => null);
    await db.ticketEvent
      .create({
        data: {
          ticketId: request.ticketId,
          type: "CHIUSURA",
          actorId,
          actorTag,
          detail: reason ? `Richiesta ${requestNumberLabel(request.number)} chiusa: ${reason}` : `Richiesta ${requestNumberLabel(request.number)} chiusa.`,
        },
      })
      .catch(() => null);
  }
  await writeLog(client, {
    type: "TICKET",
    module: "assistance",
    action: "Richiesta assistenza chiusa",
    description: `Richiesta ${requestNumberLabel(request.number)} chiusa da ${actorTag}${reason ? `: ${reason}` : "."}`,
    actorId,
    actorTag,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId: request.id, reason, ticketId: request.ticketId },
  });

  // Alla chiusura i canali assistenza tornano bloccati (se non restano altre richieste aperte).
  const revoked = await revokeAssistanceChannelsForMember(client, request.discordId, actorTag);

  const user = await client.users.fetch(request.discordId).catch(() => null);
  await user
    ?.send(
      v2Message(
        appendFooter(
          panel({
            title: `Richiesta ${requestNumberLabel(request.number)} chiusa`,
            description: `La tua richiesta di assistenza è stata chiusa da **${actorTag}**.${reason ? `\nMotivo: ${reason}` : ""}${
              revoked.length > 0 ? "\n\nI canali assistenza sono stati nuovamente bloccati." : ""
            }`,
          }),
          brandName(),
        ),
      ),
    )
    .catch(() => null);

  await refreshAssistanceMessage(client, updated);
  return `Richiesta ${requestNumberLabel(request.number)} chiusa`;
}

/** Presa in carico dal pannello web (sincronizzata con Discord). */
export async function claimAssistanceFromPanel(
  client: Client,
  requestId: string,
  actorTag: string,
): Promise<string> {
  const request = await db.assistanceRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta di assistenza non trovata.");
  if (request.status === "CLOSED") throw new Error("La richiesta è già chiusa.");
  if (request.staffId && request.staffTag !== actorTag) {
    throw new Error(`Richiesta già in carico a ${request.staffTag ?? "un altro operatore"}.`);
  }
  const updated = await db.assistanceRequest.update({
    where: { id: request.id },
    data: { status: "IN_PROGRESS", staffTag: actorTag },
  });
  if (request.ticketId) {
    await db.ticket
      .update({ where: { id: request.ticketId }, data: { status: "IN_PROGRESS", assignedToTag: actorTag } })
      .catch(() => null);
  }
  await db.assistanceEvent.create({
    data: { requestId: request.id, type: "PRESA_IN_CARICO", actorTag, detail: `Presa in carico dal pannello: ${actorTag}.` },
  });
  await writeLog(client, {
    type: "TICKET",
    module: "assistance",
    action: "Richiesta assistenza presa in carico dal pannello",
    description: `Richiesta ${requestNumberLabel(request.number)} assegnata a ${actorTag} dal pannello web.`,
    actorTag,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId: request.id },
  });
  await refreshAssistanceMessage(client, updated);
  return `Richiesta ${requestNumberLabel(request.number)} presa in carico da ${actorTag}`;
}
