import {
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Client,
} from "discord.js";
import type { BotCommand } from "@prisma/client";
import { db } from "../../lib/db";
import { FDO_DEPARTMENTS } from "../../lib/fdo";
import { brandEmbed } from "./embeds";
import { invalidateConfigCache } from "./config";
import { postTicketPanel, closeTicket, reopenTicket, claimTicketFromPanel, refreshTicketMessage } from "./tickets";
import { runAutomations, type AutomationTrigger } from "./automations";
import { syncGuildMembers } from "./members";
import {
  applyWhitelistApproved,
  notifyWhitelistDecision,
  syncWhitelistStageRoles,
  postVerificationPanel,
  restoreMemberRolesNow,
  revokeMemberRoles,
  verifyMember,
} from "./verification";
import { ensureAccessRole, postAccessPanel, revokeAccess, restoreAccess } from "./access";
import {
  callUserToAssistance,
  claimAssistanceFromPanel,
  closeAssistanceRequest,
  deliverAssistanceRequest,
  postAssistancePanel,
  revokeCalledAccess,
  syncAssistanceChannels,
} from "./assistance";
import { ensureLogChannels } from "./log-setup";
import { forceStreamCheck } from "./streamers";
import { updateMemberCounter } from "./member-counter";
import { postStaffReviewPanel } from "./staff-reviews";
import { postBandoPanel, publishRecruitment, syncRecruitmentOutcome } from "./bandi";
import { postAppointmentPanel } from "./appointments";
import { syncDiscordAssets } from "./assets";
import { createModerationCase, type ModerationInput } from "./moderation";
import { writeLog } from "./logger";
import { errorText } from "./ui";
import { publishHub } from "./hub-panel";
import { publishWhitelistPanels, syncWhitelistThread } from "./whitelist-panel";
import { handleFdo, publishFdoPanel } from "./fdo";
import { publishCommunityPanels } from "./community-panels";
import { syncStaffNicknames } from "./nicknames";
import { canCloseHubTicket, resolveHubActor } from "../hub-access";
import type { TextChannel } from "discord.js";

export const slashCommands = [
  new SlashCommandBuilder()
    .setName("comunicato-fdo")
    .setDescription("Apri l’editor di un comunicato in Comunicazioni FDO")
    .addStringOption((option) => option.setName("reparto").setDescription("Reparto che firma il comunicato").setRequired(true)
      .addChoices(...FDO_DEPARTMENTS.map((department) => ({ name: department.label, value: department.key })))),
  new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Assegna un warn a un utente")
    .addUserOption((option) => option.setName("utente").setDescription("Utente").setRequired(true))
    .addStringOption((option) => option.setName("motivo").setDescription("Motivo").setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  new SlashCommandBuilder()
    .setName("warns")
    .setDescription("Elenca i warn di un utente")
    .addUserOption((option) => option.setName("utente").setDescription("Utente").setRequired(true)),
  new SlashCommandBuilder()
    .setName("warn-remove")
    .setDescription("Rimuove un warn tramite numero caso")
    .addIntegerOption((option) => option.setName("caso").setDescription("Numero caso").setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  new SlashCommandBuilder()
    .setName("note")
    .setDescription("Aggiunge una nota amministrativa")
    .addUserOption((option) => option.setName("utente").setDescription("Utente").setRequired(true))
    .addStringOption((option) => option.setName("testo").setDescription("Nota").setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
  new SlashCommandBuilder()
    .setName("ticket-panel")
    .setDescription("Pubblica il pannello ticket nel canale corrente")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("access-panel")
    .setDescription("Pubblica il modulo di accesso assistenza nel canale corrente")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("assistance-panel")
    .setDescription("Pubblica il modulo assistenza nel canale corrente")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("stream-check")
    .setDescription("Forza il controllo delle dirette Twitch")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder()
    .setName("discord-status")
    .setDescription("Stato del bot e del sistema di gestione")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
].map((command) => command.toJSON());

export async function registerCommands(client: Client): Promise<void> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = await client.guilds.fetch(guildId);
  await guild.commands.set(slashCommands);
  console.log(`[bot] ${slashCommands.length} comandi registrati nel server ${guild.name}`);
}

async function reply(interaction: ChatInputCommandInteraction, content: string): Promise<void> {
  if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ content });
  } else {
    await interaction.reply({ content, ephemeral: true });
  }
}

export async function handleSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const name = interaction.commandName;
  if (name === "comunicato-fdo") {
    await handleFdo(interaction);
    return;
  }

  if (name === "ticket-panel") {
    if (!interaction.channel?.isTextBased() || interaction.channel.isDMBased()) {
      await reply(interaction, errorText("Usa il comando in un canale testuale."));
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    try {
      await postTicketPanel(interaction.channel as TextChannel);
      await interaction.editReply({ content: "Pannello ticket pubblicato." });
    } catch (error) {
      await interaction.editReply({ content: errorText(`Errore: ${error instanceof Error ? error.message : String(error)}`) });
    }
    return;
  }

  if (name === "access-panel") {
    if (!interaction.channel?.isTextBased() || interaction.channel.isDMBased()) {
      await reply(interaction, errorText("Usa il comando in un canale testuale."));
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await postAccessPanel(interaction.client, interaction.channel.id);
      await interaction.editReply({ content: result });
    } catch (error) {
      await interaction.editReply({ content: errorText(`Errore: ${error instanceof Error ? error.message : String(error)}`) });
    }
    return;
  }

  if (name === "assistance-panel") {
    if (!interaction.channel?.isTextBased() || interaction.channel.isDMBased()) {
      await reply(interaction, errorText("Usa il comando in un canale testuale."));
      return;
    }
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await postAssistancePanel(interaction.client, interaction.channel.id);
      await interaction.editReply({ content: result });
    } catch (error) {
      await interaction.editReply({ content: errorText(`Errore: ${error instanceof Error ? error.message : String(error)}`) });
    }
    return;
  }

  if (name === "stream-check") {
    await interaction.deferReply({ ephemeral: true });
    try {
      const result = await forceStreamCheck(interaction.client);
      await interaction.editReply({ content: result });
    } catch (error) {
      await interaction.editReply({ content: errorText(`Errore: ${error instanceof Error ? error.message : String(error)}`) });
    }
    return;
  }

  if (name === "discord-status") {
    await interaction.deferReply({ ephemeral: true });
    const [openTickets, liveStreamers, users, recentLogs] = await Promise.all([
      db.ticket.count({ where: { status: { not: "CLOSED" } } }),
      db.streamSession.count({ where: { endedAt: null } }),
      db.accessRequest.count({ where: { status: "APPROVED" } }),
      db.logEntry.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } }),
    ]);
    const embed = brandEmbed({
      title: "Stato sistema",
      fields: [
        { name: "Bot", value: "Online", inline: true },
        { name: "Latenza", value: `${interaction.client.ws.ping} ms`, inline: true },
        { name: "Membri", value: String(interaction.guild?.memberCount ?? "—"), inline: true },
        { name: "Ticket aperti", value: String(openTickets), inline: true },
        { name: "Live attive", value: String(liveStreamers), inline: true },
        { name: "Accessi attivi", value: String(users), inline: true },
        { name: "Eventi log 24h", value: String(recentLogs), inline: true },
      ],
      footer: "Riverside RP · gestione Discord",
    });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (name === "warn" || name === "note") {
    const user = interaction.options.getUser("utente", true);
    const reason = interaction.options.getString(name === "warn" ? "motivo" : "testo", true);
    const moderator = interaction.user;
    const record = await createModerationCase(interaction.client, {
      action: name === "warn" ? "WARN" : "NOTE",
      discordId: user.id,
      discordTag: user.tag,
      moderatorId: moderator.id,
      moderatorTag: moderator.tag,
      reason,
    });
    if (name === "warn") {
      await user
        .send({
          embeds: [
            brandEmbed({
              title: "Warn ricevuto",
              description: `Motivo: ${reason}\nCaso: #${record.caseNumber}`,
              color: 0xb4453c,
            }),
          ],
        })
        .catch(() => null);
    }
    await reply(interaction, `${name === "warn" ? "Warn" : "Nota"} registrato (caso #${record.caseNumber}).`);
    return;
  }

  if (name === "warns") {
    const user = interaction.options.getUser("utente", true);
    const cases = await db.moderationCase.findMany({
      where: { discordId: user.id, action: "WARN", active: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    const embed = new EmbedBuilder()
      .setColor(0x4d7cf0)
      .setTitle(`Warn attivi · ${user.tag}`)
      .setDescription(
        cases.length === 0
          ? "Nessun warn attivo."
          : cases
              .map(
                (item) =>
                  `**#${item.caseNumber}** · ${item.createdAt.toISOString().slice(0, 10)} · ${item.moderatorTag}\n${item.reason}`,
              )
              .join("\n\n"),
      );
    await interaction.reply({ embeds: [embed], ephemeral: true });
    return;
  }

  if (name === "warn-remove") {
    const caseNumber = interaction.options.getInteger("caso", true);
    const found = await db.moderationCase.findFirst({ where: { caseNumber, action: "WARN" } });
    if (!found) {
      await reply(interaction, errorText(`Caso #${caseNumber} non trovato.`));
      return;
    }
    await db.moderationCase.update({ where: { id: found.id }, data: { active: false } });
    await createModerationCase(interaction.client, {
      action: "WARN_REMOVE",
      discordId: found.discordId,
      discordTag: found.discordTag,
      moderatorId: interaction.user.id,
      moderatorTag: interaction.user.tag,
      reason: `Rimosso warn #${caseNumber}`,
      active: false,
    });
    await reply(interaction, `Warn #${caseNumber} rimosso.`);
  }
}

/** Esecuzione dei comandi accodati dal pannello web. */
async function executeCommand(client: Client, command: BotCommand): Promise<string> {
  const payload = (command.payload as Record<string, unknown> | null) ?? {};
  const actorTag = String(payload.actorTag ?? "Pannello web");

  switch (command.type) {
    case "SYNC_STAFF_NICKNAMES":
      invalidateConfigCache();
      return syncStaffNicknames(client);
    case "POST_COMMUNITY_PANELS":
      return publishCommunityPanels(client);
    case "POST_RECRUITMENT_PANELS":
      return publishRecruitment(client);
    case "SYNC_RECRUITMENT_OUTCOME":
      return syncRecruitmentOutcome(client, String(payload.applicationId ?? ""), String(payload.status ?? ""), String(payload.reviewedAt ?? ""));
    case "POST_FDO_PANEL":
      return publishFdoPanel(client);
    case "POST_WHITELIST_PANELS":
      return publishWhitelistPanels(client);
    case "WHITELIST_SYNC_THREAD":
      return syncWhitelistThread(client, String(payload.applicationId ?? ""));
    case "HUB_SYNC_PANEL":
      return publishHub(client, String(payload.guildId ?? ""), payload.explicit === true);
    case "HUB_CLOSE_TICKET":
    case "HUB_CALL_USER": {
      const guildId = process.env.DISCORD_GUILD_ID;
      if (!guildId || payload.guildId !== guildId || typeof payload.actorDiscordId !== "string") throw new Error("Operatore Hub non valido.");
      const guild = await client.guilds.fetch(guildId);
      const member = await guild.members.fetch({ user: payload.actorDiscordId, force: true });
      const actor = await resolveHubActor(member.id, [...member.roles.cache.keys()]);
      if (command.type === "HUB_CLOSE_TICKET") {
        const ticketId = String(payload.ticketId ?? "");
        if (!await canCloseHubTicket(actor, ticketId)) throw new Error("Pratica non accessibile.");
        return closeTicket(client, ticketId, member.id, member.user.tag, String(payload.reason ?? "").trim().slice(0, 300) || null);
      }
      if (!actor.permissions.has("hub.convocations.manage")) throw new Error("Autorizzazione Hub insufficiente.");
      const target = String(payload.discordId ?? "");
      const reason = String(payload.reason ?? "").trim().slice(0, 400);
      if (!/^\d{17,20}$/.test(target) || target === actor.discordId || !reason) throw new Error("Dati convocazione non validi.");
      return callUserToAssistance(client, { discordId: target, note: reason }, member.user.tag);
    }
    case "POST_TICKET_PANEL": {
      const channelId = String(payload.channelId ?? "");
      const channel = await client.channels.fetch(channelId).catch(() => null);
      if (!channel?.isTextBased() || channel.isDMBased()) throw new Error("Canale non valido");
      const categoryKeys = Array.isArray(payload.categoryKeys)
        ? payload.categoryKeys.map((key) => String(key)).filter(Boolean)
        : undefined;
      await postTicketPanel(channel as TextChannel, categoryKeys);
      return "Pannello ticket pubblicato";
    }
    case "POST_STAFF_REVIEW_PANEL": {
      return postStaffReviewPanel(client, String(payload.channelId ?? ""));
    }
    case "POST_BANDO_PANEL": {
      return postBandoPanel(client, String(payload.channelId ?? ""));
    }
    case "POST_APPOINTMENT_PANEL": {
      return postAppointmentPanel(client, String(payload.channelId ?? ""));
    }
    case "POST_ACCESS_PANEL": {
      const channelId = String(payload.channelId ?? "");
      return postAccessPanel(client, channelId);
    }
    case "CLOSE_TICKET":
      return closeTicket(client, String(payload.ticketId), null, actorTag, String(payload.reason ?? "Chiuso dal pannello"));
    case "TICKET_CLAIM":
      return claimTicketFromPanel(client, String(payload.ticketId), actorTag);
    case "TICKET_REFRESH_PANEL":
      return refreshTicketMessage(client, String(payload.ticketId ?? ""));
    case "ASSIGN_DISCORD_ROLE": {
      const discordId = String(payload.discordId ?? "");
      const roleId = String(payload.roleId ?? "");
      const guild = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "");
      if (!guild) throw new Error("Server non disponibile");
      const member = await guild.members.fetch(discordId).catch(() => null);
      if (!member) throw new Error(`Utente ${discordId} non presente nel server`);
      if (member.roles.cache.has(roleId)) return `Ruolo ${roleId} già presente su ${discordId}`;
      await member.roles.add(roleId, "Assegnazione dal pannello Riverside RP");
      return `Ruolo ${roleId} assegnato a ${discordId}`;
    }
    case "REMOVE_DISCORD_ROLE": {
      const discordId = String(payload.discordId ?? "");
      const roleId = String(payload.roleId ?? "");
      const guild = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "");
      if (!guild) throw new Error("Server non disponibile");
      const member = await guild.members.fetch(discordId).catch(() => null);
      if (!member) throw new Error(`Utente ${discordId} non presente nel server`);
      if (!member.roles.cache.has(roleId)) return `Ruolo ${roleId} non presente su ${discordId}`;
      await member.roles.remove(roleId, "Revoca dal pannello Riverside RP");
      return `Ruolo ${roleId} rimosso a ${discordId}`;
    }
    case "RUN_AUTOMATIONS": {
      await runAutomations(client, String(payload.trigger) as AutomationTrigger, {
        discordId: payload.discordId ? String(payload.discordId) : undefined,
        memberId: payload.memberId ? String(payload.memberId) : undefined,
        actorTag,
        values: (payload.values as Record<string, string | number> | undefined) ?? {},
      });
      return `Automazioni eseguite per ${String(payload.trigger)}`;
    }
    case "SYNC_MEMBERS": {
      const result = await syncGuildMembers(client);
      return `Utenti sincronizzati: ${result.total} membri (${result.created} nuovi)`;
    }
    case "MANUAL_VERIFY": {
      const discordId = String(payload.discordId ?? "");
      const guild = client.guilds.cache.get(process.env.DISCORD_GUILD_ID ?? "");
      if (!guild) throw new Error("Server non disponibile");
      const member = await guild.members.fetch(discordId).catch(() => null);
      if (!member) throw new Error(`Utente ${discordId} non presente nel server`);
      const result = await verifyMember(client, member, `Pannello · ${actorTag}`);
      return result.already ? "Utente già verificato" : "Verifica manuale completata";
    }
    case "POST_VERIFICATION_PANEL": {
      return postVerificationPanel(client, String(payload.channelId ?? ""));
    }
    case "WHITELIST_APPROVE": {
      return applyWhitelistApproved(client, String(payload.memberId ?? ""), typeof payload.applicationId === "string" ? payload.applicationId : undefined);
    }
    case "WHITELIST_PENDING_ROLES": {
      await syncWhitelistStageRoles(client, String(payload.discordId ?? ""), "PENDING");
      return "Ruolo attesa whitelist sincronizzato.";
    }
    case "WHITELIST_NOTIFY": {
      return notifyWhitelistDecision(client, {
        discordId: String(payload.discordId ?? ""),
        outcome: String(payload.outcome ?? ""),
        applicationId: typeof payload.applicationId === "string" ? payload.applicationId : undefined,
        reason: payload.reason ? String(payload.reason) : null,
        topics: payload.topics ? String(payload.topics) : null,
        retryAt: payload.retryAt ? String(payload.retryAt) : null,
        detail: payload.detail ? String(payload.detail) : null,
      });
    }
    case "RESTORE_MEMBER_ROLES": {
      return restoreMemberRolesNow(client, String(payload.discordId ?? ""));
    }
    case "REVOKE_MEMBER_ROLES": {
      const roleIds = Array.isArray(payload.roleIds) ? payload.roleIds.map((roleId) => String(roleId)) : [];
      return revokeMemberRoles(client, String(payload.discordId ?? ""), roleIds);
    }
    case "POST_ASSISTANCE_PANEL": {
      return postAssistancePanel(client, payload.channelId ? String(payload.channelId) : undefined);
    }
    case "ASSISTANCE_RETRY_DELIVERY": {
      return deliverAssistanceRequest(client, String(payload.requestId ?? ""), actorTag);
    }
    case "ASSISTANCE_CLAIM": {
      return claimAssistanceFromPanel(client, String(payload.requestId ?? ""), actorTag);
    }
    case "ASSISTANCE_CALL_USER": {
      return callUserToAssistance(
        client,
        {
          discordId: String(payload.discordId ?? ""),
          reason: payload.reason ? String(payload.reason) : "DISCORD",
          note: payload.note ? String(payload.note) : undefined,
        },
        actorTag,
      );
    }
    case "ASSISTANCE_UNCALL_USER": {
      return revokeCalledAccess(client, String(payload.accessId ?? ""), actorTag);
    }
    case "ASSISTANCE_SYNC_CHANNELS": {
      return syncAssistanceChannels(client, actorTag);
    }
    case "ASSISTANCE_CLOSE": {
      return closeAssistanceRequest(
        client,
        String(payload.requestId ?? ""),
        null,
        actorTag,
        payload.reason ? String(payload.reason) : null,
      );
    }
    case "REOPEN_TICKET":
      return reopenTicket(client, String(payload.ticketId), null, actorTag);
    case "ACCESS_REVOKE":
      return revokeAccess(client, String(payload.requestId), actorTag);
    case "ACCESS_RESTORE":
      return restoreAccess(client, String(payload.requestId), actorTag);
    case "STREAM_CHECK":
      return forceStreamCheck(client);
    case "SYNC_DISCORD_ASSETS": {
      const result = await syncDiscordAssets(client);
      return `Sincronizzati ${result.roles} ruoli e ${result.channels} canali`;
    }
    case "ENSURE_LOG_CHANNELS": {
      const result = await ensureLogChannels(client);
      return `Canali di log: ${result.created.length} creati, ${result.existing.length} presenti nella categoria ${result.categoryId}`;
    }
    case "SETUP_ACCESS_ROLE": {
      const roleId = await ensureAccessRole(client);
      return `Ruolo accesso assistenza: ${roleId}`;
    }
    case "UPDATE_COUNTER": {
      const name = await updateMemberCounter(client, true);
      return name ? `Contatore aggiornato: ${name}` : "Contatore già allineato o disattivato";
    }
    case "SYNC_CONFIG":
      invalidateConfigCache();
      return "Configurazione ricaricata";
    case "MODERATION_NOTE": {
      const input = payload as unknown as ModerationInput;
      const result = await createModerationCase(client, input);
      return `Caso #${result.caseNumber} registrato`;
    }
    default:
      throw new Error(`Comando sconosciuto: ${command.type}`);
  }
}

/** Elabora la coda dei comandi provenienti dal pannello web. */
export async function processCommandQueue(client: Client): Promise<void> {
  const pending = await db.botCommand.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 5,
  });
  for (const command of pending) {
    const claimed = await db.botCommand.updateMany({
      where: { id: command.id, status: "PENDING" },
      data: { status: "RUNNING" },
    });
    if (claimed.count === 0) continue;
    try {
      const result = await executeCommand(client, command);
      await db.botCommand.update({
        where: { id: command.id },
        data: { status: "DONE", result, processedAt: new Date() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const attempts = command.attempts + 1;
      const retryable = attempts < 3;
      await db.botCommand.update({
        where: { id: command.id },
        data: {
          status: retryable ? "PENDING" : "FAILED",
          attempts,
          error: message,
          processedAt: retryable ? null : new Date(),
        },
      });
      await writeLog(client, {
        type: "SYSTEM",
        module: "automations",
        action: retryable ? "Comando in coda riprogrammato" : "Comando in coda fallito",
        description: `${command.type}: ${message}${retryable ? ` · nuovo tentativo ${attempts}/3` : ""}`,
        outcome: retryable ? "OK" : "ERROR",
        meta: { commandId: command.id, attempts },
      });
    }
  }
}
