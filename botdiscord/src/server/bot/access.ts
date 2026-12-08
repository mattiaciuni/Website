import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Client,
  type GuildMember,
  type ModalSubmitInteraction,
  type TextChannel,
} from "discord.js";
import { db } from "../../lib/db";
import { json } from "../../lib/json";
import { FIELDS_PER_MODAL, parseQuestions, type FormQuestion } from "../../lib/discord-types";
import { buttonRow, errorText, panel, v2Message } from "./ui";
import { getAccessConfig, isModuleEnabled } from "./config";
import { writeLog, withRetry } from "./logger";

const FORM_KEY = "access";

type AccessConfig = Awaited<ReturnType<typeof getAccessConfig>>;

function groupsOf(questions: FormQuestion[]): FormQuestion[][] {
  const groups: FormQuestion[][] = [];
  for (let i = 0; i < questions.length; i += FIELDS_PER_MODAL) {
    groups.push(questions.slice(i, i + FIELDS_PER_MODAL));
  }
  return groups;
}

function buildModal(draftId: string, questions: FormQuestion[], step: number): ModalBuilder {
  const groups = groupsOf(questions);
  const chunk = groups[step] ?? [];
  const modal = new ModalBuilder()
    .setCustomId(`access:modal:${draftId}:${step}`)
    .setTitle(`Accesso assistenza (${step + 1}/${groups.length})`.slice(0, 45));
  for (const question of chunk) {
    const input = new TextInputBuilder()
      .setCustomId(`q_${question.key}`.slice(0, 100))
      .setLabel(question.label.slice(0, 45))
      .setStyle(question.style === "long" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(question.required !== false)
      .setMaxLength(Math.min(Math.max(question.maxLength ?? 400, 1), 4000));
    if (question.placeholder) input.setPlaceholder(question.placeholder.slice(0, 100));
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  }
  return modal;
}

/** Crea (se manca) il ruolo ACCESSO ASSISTENZA e lo salva nella configurazione. */
export async function ensureAccessRole(client: Client): Promise<string> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const config = await db.accessFormConfig.findUnique({ where: { id: "main" } });

  if (config?.grantedRoleId) {
    const existing = await guild.roles.fetch(config.grantedRoleId).catch(() => null);
    if (existing) return existing.id;
  }

  const role = await guild.roles.create({
    name: "ACCESSO ASSISTENZA",
    color: 0x4d7cf0,
    mentionable: false,
    reason: "Ruolo per l'accesso ai canali di assistenza Riverside RP",
  });
  await db.accessFormConfig.upsert({
    where: { id: "main" },
    create: { id: "main", grantedRoleId: role.id },
    update: { grantedRoleId: role.id },
  });
  await writeLog(client, {
    type: "STAFF",
    module: "access_control",
    action: "Ruolo accesso creato",
    description: `Creato il ruolo ${role.name} (${role.id}) per l'accesso ai canali di assistenza.`,
    meta: { roleId: role.id },
  });
  return role.id;
}

export async function postAccessPanel(client: Client, channelId: string): Promise<string> {
  const config = await getAccessConfig();
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error("Canale di accesso non trovato o non testuale");
  }
  const container = panel({
    title: config.title,
    description: config.body,
    accentColor: 5078256,
  }).addActionRowComponents(
    buttonRow(
      new ButtonBuilder()
        .setCustomId("access:start")
        .setLabel((config.buttonLabel || "RICHIEDI ACCESSO ALL'ASSISTENZA").slice(0, 80))
        .setStyle(ButtonStyle.Primary),
    ),
  );
  const message = await (channel as TextChannel).send(v2Message(container));
  await db.accessFormConfig.update({
    where: { id: "main" },
    data: { channelId, messageId: message.id },
  });
  return `Pannello accesso pubblicato in #${(channel as TextChannel).name}`;
}

/** Click sul pulsante: crea una bozza e apre il primo modal. */
export async function handleAccessStart(interaction: ButtonInteraction): Promise<void> {
  if (!(await isModuleEnabled("access_control"))) {
    await interaction.reply({ content: errorText("Sistema di accesso disattivato."), ephemeral: true });
    return;
  }
  const config = await getAccessConfig();
  if (!config.enabled) {
    await interaction.reply({ content: errorText("Sistema di accesso disattivato."), ephemeral: true });
    return;
  }
  if (!config.grantedRoleId) {
    await writeLog(interaction.client, {
      type: "SYSTEM",
      module: "access_control",
      action: "Configurazione incompleta",
      description: "Nessun ruolo di accesso configurato: impossibile gestire le richieste.",
    });
    await interaction.reply({ content: errorText("Sistema non configurato: contatta un amministratore."), ephemeral: true });
    return;
  }
  const member = interaction.guild
    ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
    : null;
  if (!member) {
    await interaction.reply({ content: errorText("Operazione disponibile solo nel server."), ephemeral: true });
    return;
  }
  if (member.roles.cache.has(config.grantedRoleId)) {
    await interaction.reply({ content: errorText("Hai già accesso ai canali di assistenza."), ephemeral: true });
    return;
  }

  const questions = parseQuestions(config.questions);
  if (questions.length === 0) {
    await interaction.reply({ content: errorText("Modulo non configurato: contatta un amministratore."), ephemeral: true });
    return;
  }

  await db.formDraft.deleteMany({ where: { discordId: interaction.user.id, formKey: FORM_KEY } });
  const draft = await db.formDraft.create({
    data: { discordId: interaction.user.id, formKey: FORM_KEY, data: {}, step: 0 },
  });
  await interaction.showModal(buildModal(draft.id, questions, 0));
}

export async function handleAccessModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const draftId = parts[2];
  const step = Number(parts[3] ?? 0);
  const draft = await db.formDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.discordId !== interaction.user.id) {
    await interaction.reply({ content: errorText("Sessione modulo scaduta. Ricomincia dal pulsante."), ephemeral: true });
    return;
  }
  const config = await getAccessConfig();
  const questions = parseQuestions(config.questions);
  const groups = groupsOf(questions);
  const chunk = groups[step] ?? [];
  const answers = { ...((draft.data as Record<string, string> | null) ?? {}) };
  const missing: string[] = [];
  for (const question of chunk) {
    const value = interaction.fields.getTextInputValue(`q_${question.key}`.slice(0, 100)).trim();
    if (question.required !== false && !value) missing.push(question.label);
    answers[question.key] = value;
  }
  if (missing.length > 0) {
    await interaction.reply({ content: errorText(`Compila i campi obbligatori: ${missing.join(", ")}.`), ephemeral: true });
    return;
  }

  const nextStep = step + 1;
  if (nextStep < groups.length) {
    await db.formDraft.update({ where: { id: draft.id }, data: { data: answers, step: nextStep } });
    await interaction.reply({
      content: `Passaggio ${step + 1} di ${groups.length} completato.`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`access:next:${draft.id}:${nextStep}`)
            .setLabel(`Continua (${nextStep + 1}/${groups.length})`)
            .setStyle(ButtonStyle.Primary),
        ),
      ],
      ephemeral: true,
    });
    return;
  }

  await finalizeAccess(interaction, draft.id, answers, config);
}

export async function handleAccessNext(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const draftId = parts[2];
  const step = Number(parts[3] ?? 0);
  const draft = await db.formDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.discordId !== interaction.user.id) {
    await interaction.reply({ content: errorText("Sessione modulo scaduta. Ricomincia dal pulsante."), ephemeral: true });
    return;
  }
  const config = await getAccessConfig();
  const questions = parseQuestions(config.questions);
  await interaction.showModal(buildModal(draft.id, questions, step));
}

function pick(answers: Record<string, string>, keys: string[]): string {
  for (const key of keys) {
    if (answers[key] && answers[key].trim()) return answers[key].trim();
  }
  return "";
}

async function grantVisibility(client: Client, roleId: string, channelIds: string[]): Promise<void> {
  for (const channelId of channelIds) {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.isDMBased()) continue;
    if (!("permissionOverwrites" in channel)) continue;
    await channel.permissionOverwrites
      .edit(roleId, { ViewChannel: true, ReadMessageHistory: true })
      .catch(() => null);
  }
}

async function finalizeAccess(
  interaction: ModalSubmitInteraction,
  draftId: string,
  answers: Record<string, string>,
  config: AccessConfig,
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild;
  if (!guild || !config.grantedRoleId) {
    await interaction.editReply({ content: errorText("Configurazione non valida: contatta un amministratore.") });
    return;
  }

  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!member) {
    await interaction.editReply({ content: errorText("Membro non trovato nel server.") });
    return;
  }
  if (member.roles.cache.has(config.grantedRoleId)) {
    await db.formDraft.deleteMany({ where: { id: draftId } });
    await interaction.editReply({ content: errorText("Hai già accesso ai canali di assistenza.") });
    return;
  }

  const windowStart = new Date(Date.now() - config.duplicateWindowHours * 60 * 60 * 1000);
  const duplicate = await db.accessRequest.findFirst({
    where: {
      discordId: interaction.user.id,
      OR: [
        { status: "APPROVED", createdAt: { gte: windowStart } },
        { status: "PENDING", createdAt: { gte: windowStart } },
      ],
    },
  });
  if (duplicate) {
    await interaction.editReply({
      content: errorText("Hai già una richiesta attiva o un accesso recente. Contatta lo staff se hai bisogno di assistenza."),
    });
    return;
  }

  // Requisiti Discord configurabili: verificati prima di creare la richiesta.
  const missingRoles = config.requiredRoleIds.filter((roleId) => !member.roles.cache.has(roleId));
  if (missingRoles.length > 0) {
    await db.formDraft.deleteMany({ where: { id: draftId } });
    await writeLog(interaction.client, {
      type: "USER",
      module: "access_control",
      action: "Requisiti accesso non soddisfatti",
      description: `${interaction.user.tag} non possiede ${missingRoles.length} ruolo/i richiesto/i: accesso non assegnato.`,
      targetId: interaction.user.id,
      targetTag: interaction.user.tag,
      meta: { missingRoles, requiredRoleIds: config.requiredRoleIds },
    });
    await interaction.editReply({
      content: errorText(`Requisiti Discord non soddisfatti. Ruoli richiesti mancanti: ${missingRoles
        .map((id) => `<@&${id}>`)
        .join(", ")}. Accesso non assegnato: contatta lo staff se ritieni sia un errore.`),
    });
    return;
  }

  const icName = pick(answers, ["ic_name", "nome_ic", "nome_e_cognome_ic", "nome_cognome", "nome"]);
  const discordName = pick(answers, ["discord_name", "nome_discord"]) || interaction.user.username;
  const steamHex = pick(answers, ["steam_hex", "steamhex", "hex"]);
  const steamId = pick(answers, ["steam_id", "steamid"]);
  const whitelistStatus = pick(answers, ["whitelist", "whitelist_status", "stato_whitelist"]);
  const assistanceType = pick(answers, ["assistance_type", "tipologia", "tipo_assistenza"]);
  const description = pick(answers, ["description", "descrizione", "motivo"]);

  const missing: string[] = [];
  if (!icName) missing.push("Nome e cognome IC");
  if (!steamHex) missing.push("Steam Hex");
  if (!steamId) missing.push("Steam ID");
  if (!whitelistStatus) missing.push("Stato whitelist");
  if (!assistanceType) missing.push("Tipologia assistenza");
  if (!description) missing.push("Descrizione");
  if (missing.length > 0) {
    await interaction.editReply({ content: errorText(`Dati mancanti: ${missing.join(", ")}.`) });
    return;
  }

  const request = await db.accessRequest.create({
    data: {
      discordId: interaction.user.id,
      discordTag: interaction.user.tag,
      icName,
      discordName,
      steamHex,
      steamId,
      whitelistStatus,
      assistanceType,
      description,
      extra: json(answers),
      status: "PENDING",
      grantedRoleId: config.grantedRoleId,
    },
  });

  try {
    await withRetry(() => member.roles.add(config.grantedRoleId!, "Accesso assistenza approvato"), {
      label: "ruolo accesso assistenza",
    });
    await grantVisibility(interaction.client, config.grantedRoleId, config.visibleChannelIds);
    await db.accessRequest.update({ where: { id: request.id }, data: { status: "APPROVED" } });
    await db.formDraft.deleteMany({ where: { id: draftId } });

    // Anagrafica unica: aggiorna il profilo centrale con i dati del modulo.
    const nameParts = icName.split(/\s+/);
    await db.member.upsert({
      where: { discordId: interaction.user.id },
      create: {
        discordId: interaction.user.id,
        discordUsername: interaction.user.tag,
        discordAvatar: interaction.user.displayAvatarURL({ size: 256, extension: "png" }),
        icFirstName: nameParts[0] ?? null,
        icLastName: nameParts.slice(1).join(" ") || null,
        steamHex,
        steamId,
        verificationStatus: "VERIFIED",
      },
      update: {
        discordUsername: interaction.user.tag,
        discordAvatar: interaction.user.displayAvatarURL({ size: 256, extension: "png" }),
        icFirstName: nameParts[0] ?? null,
        icLastName: nameParts.slice(1).join(" ") || null,
        steamHex,
        steamId,
      },
    });

    await writeLog(interaction.client, {
      type: "USER",
      module: "access_control",
      action: "Accesso assistenza concesso",
      description: `${interaction.user.tag} ha completato il modulo di accesso (Steam Hex ${steamHex}). Ruolo <@&${config.grantedRoleId}> assegnato.`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      targetId: interaction.user.id,
      targetTag: interaction.user.tag,
      meta: {
        requestId: request.id,
        steamHex,
        steamId,
        whitelistStatus,
        assistanceType,
        roleId: config.grantedRoleId,
        answers,
      },
    });

    await interaction.editReply({
      content: "Richiesta inviata. Accesso ai canali di assistenza abilitato con successo.",
    });
    await member
      .send(
        v2Message(
          panel({
            title: "Accesso assistenza abilitato",
            description: `Il tuo accesso ai canali di assistenza è attivo.\n\n**Steam Hex**\n${steamHex}\n\n**Tipologia**\n${assistanceType}`,
          }),
        ),
      )
      .catch(() => null);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db.accessRequest.update({ where: { id: request.id }, data: { status: "PENDING", error: message } });
    await db.formDraft.deleteMany({ where: { id: draftId } });
    await writeLog(interaction.client, {
      type: "SYSTEM",
      module: "access_control",
      action: "Assegnazione accesso fallita",
      description: `Richiesta di ${interaction.user.tag} salvata ma ruolo non assegnato: ${message}`,
      actorId: interaction.user.id,
      actorTag: interaction.user.tag,
      targetId: interaction.user.id,
      targetTag: interaction.user.tag,
      meta: { requestId: request.id },
    });
    await interaction.editReply({
      content: errorText(`Procedura non completata: ${message}. La richiesta è stata registrata, contatta lo staff.`),
    });
  }
}

/** Revoca manuale dal pannello web (tramite coda comandi). */
export async function revokeAccess(client: Client, requestId: string, actorTag: string): Promise<string> {
  const request = await db.accessRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata");
  const guildId = process.env.DISCORD_GUILD_ID;
  const guild = guildId ? await client.guilds.fetch(guildId).catch(() => null) : null;
  if (!guild) throw new Error("Server Discord non disponibile");
  const member = await guild.members.fetch(request.discordId).catch(() => null);
  const roleId = request.grantedRoleId;
  if (member && roleId) {
    await withRetry(() => member.roles.remove(roleId, `Revoca accesso da ${actorTag}`), { label: "revoca ruolo" });
  }
  await db.accessRequest.update({
    where: { id: request.id },
    data: { status: "REVOKED", revokedAt: new Date(), revokeReason: `Revocato da ${actorTag}`, reviewedBy: actorTag, reviewedAt: new Date() },
  });
  await writeLog(client, {
    type: "USER",
    module: "access_control",
    action: "Accesso revocato",
    description: `Accesso di ${request.discordTag} revocato da ${actorTag}.`,
    actorTag,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId: request.id },
  });
  return "Accesso revocato";
}

export async function restoreAccess(client: Client, requestId: string, actorTag: string): Promise<string> {
  const request = await db.accessRequest.findUnique({ where: { id: requestId } });
  if (!request) throw new Error("Richiesta non trovata");
  const config = await db.accessFormConfig.findUnique({ where: { id: "main" } });
  const roleId = request.grantedRoleId ?? config?.grantedRoleId;
  if (!roleId) throw new Error("Nessun ruolo di accesso configurato");
  const guildId = process.env.DISCORD_GUILD_ID;
  const guild = guildId ? await client.guilds.fetch(guildId).catch(() => null) : null;
  if (!guild) throw new Error("Server Discord non disponibile");
  const member = await guild.members.fetch(request.discordId).catch(() => null);
  if (!member) throw new Error("Utente non più presente nel server");
  await withRetry(() => member.roles.add(roleId, `Ripristino accesso da ${actorTag}`), { label: "ripristino ruolo" });
  await grantVisibility(client, roleId, config?.visibleChannelIds ?? []);
  await db.accessRequest.update({
    where: { id: request.id },
    data: { status: "APPROVED", revokedAt: null, revokeReason: null, reviewedBy: actorTag, reviewedAt: new Date(), error: null },
  });
  await writeLog(client, {
    type: "USER",
    module: "access_control",
    action: "Accesso ripristinato",
    description: `Accesso di ${request.discordTag} ripristinato da ${actorTag}.`,
    actorTag,
    targetId: request.discordId,
    targetTag: request.discordTag,
    meta: { requestId: request.id },
  });
  return "Accesso ripristinato";
}

/** Il ruolo può essere assegnato solo dal bot: rimuove assegnazioni manuali non autorizzate. */
export async function guardManualRoleGrant(
  client: Client,
  member: GuildMember,
  addedRoleIds: string[],
  trusted = false,
): Promise<void> {
  if (!(await isModuleEnabled("access_control"))) return;
  const config = await getAccessConfig();
  if (!config.grantedRoleId || !addedRoleIds.includes(config.grantedRoleId)) return;
  if (trusted) {
    await writeLog(client, {
      type: "STAFF",
      module: "access_control",
      action: "Assegnazione manuale staff consentita",
      description: `Il ruolo accesso assistenza è stato assegnato a ${member.user.tag} da Staff/Admin: nessuna rimozione automatica.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId: config.grantedRoleId },
    });
    return;
  }
  const request = await db.accessRequest.findFirst({
    where: { discordId: member.id, status: { in: ["APPROVED", "PENDING"] } },
    orderBy: { createdAt: "desc" },
  });
  if (request) return;
  await member.roles.remove(config.grantedRoleId, "Assegnazione manuale non autorizzata").catch(() => null);
  await writeLog(client, {
    type: "SYSTEM",
    module: "access_control",
    action: "Assegnazione manuale bloccata",
    description: `Il ruolo di accesso assistenza è stato rimosso da ${member.user.tag}: nessuna richiesta approvata.`,
    targetId: member.id,
    targetTag: member.user.tag,
    meta: { roleId: config.grantedRoleId },
  });
}

/** Revoca automatica quando l'utente perde i requisiti configurati. */
export async function evaluateAccessRevocation(
  client: Client,
  member: GuildMember,
  removedRoleIds: string[],
): Promise<void> {
  if (!(await isModuleEnabled("access_control"))) return;
  const rules = await db.accessRevocationRule.findMany({ where: { enabled: true, type: "ROLE_MISSING" } });
  for (const rule of rules) {
    if (!rule.roleId || !removedRoleIds.includes(rule.roleId)) continue;
    if (member.roles.cache.has(rule.roleId)) continue;
    const request = await db.accessRequest.findFirst({
      where: { discordId: member.id, status: "APPROVED" },
      orderBy: { createdAt: "desc" },
    });
    if (!request) continue;
    const config = await getAccessConfig();
    if (config.grantedRoleId) {
      await member.roles.remove(config.grantedRoleId, `Revoca automatica: regola ${rule.name}`).catch(() => null);
    }
    await db.accessRequest.update({
      where: { id: request.id },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
        revokeReason: `Revoca automatica: requisito ${rule.name} non più soddisfatto`,
      },
    });
    await writeLog(client, {
      type: "USER",
      module: "access_control",
      action: "Accesso revocato automaticamente",
      description: `${member.user.tag} ha perso il requisito "${rule.name}": accesso assistenza revocato.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { ruleId: rule.id, requestId: request.id },
    });
  }
}
