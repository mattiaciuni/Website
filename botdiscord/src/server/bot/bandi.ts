import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ComponentType,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  OverwriteType,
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
import type { Application, BandoConfig } from "@prisma/client";
import { db } from "../../lib/db";
import { json } from "../../lib/json";
import { groupsOf, parseBandoQuestions, type BandoQuestion } from "../../lib/bandi";
import { RECRUITMENT_BANDI, RECRUITMENT_CITIZEN_ROLE_ID, STAFF_INTERVIEW_CHANNEL_ID } from "../../lib/recruitment";
import { isRecruitmentBando, reviewRecruitment } from "../recruitment-review";
import { brandEmbed } from "./embeds";
import { appendFooter, buttonRow, errorText, hasComponentCustomId, panel, selectRow, text, v2Ephemeral, v2Message } from "./ui";
import { notifyHub } from "./hub-notifications";
import { writeLog } from "./logger";

type DraftAnswers = Record<string, string>;

function groupsFor(config: BandoConfig): BandoQuestion[][] {
  return groupsOf(parseBandoQuestions(config.questions));
}

function buildModal(config: BandoConfig, draftId: string, step: number): ModalBuilder {
  const groups = groupsFor(config);
  const chunk = groups[step] ?? [];
  const section = chunk.find((question) => question.section)?.section;
  const base = isRecruitmentBando(config.key) ? config.title || config.label : section ? `${config.label} · ${section}` : config.label;
  const stepLabel = ` (${step + 1}/${groups.length})`;
  const modal = new ModalBuilder()
    .setCustomId(`bando:modal:${draftId}:${step}`)
    .setTitle(`${base.slice(0, 45 - stepLabel.length)}${stepLabel}`);
  for (const [index, question] of chunk.entries()) {
    const input = new TextInputBuilder()
      .setCustomId(`q_${question.key}`.slice(0, 100))
      .setStyle(question.style === "long" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(question.required);
    if (isRecruitmentBando(config.key)) input.setMaxLength(question.style === "long" ? 850 : 250);
    const label = new LabelBuilder().setTextInputComponent(input);
    if (question.label.length <= 45) label.setLabel(question.label);
    else label.setLabel(`Domanda ${step * 5 + index + 1}`).setDescription(question.label);
    modal.addLabelComponents(label);
  }
  return modal;
}

/** Pubblica il pannello con il menu di tutti i bandi attivi. */
export async function postBandoPanel(client: Client, channelId: string): Promise<string> {
  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error("Canale bandi non valido o non accessibile.");
  }
  const textChannel = channel as TextChannel;
  const configs = await db.bandoConfig.findMany({
    where: { enabled: true },
    orderBy: [{ position: "asc" }, { label: "asc" }],
  });
  if (configs.length === 0) throw new Error("Nessun bando attivo da pubblicare.");

  const bannerName = "bandi-candidature.png";
  const container = panel({
    title: "Bandi e Candidature · Riverside RP",
    description:
      "Seleziona dal menu il bando per cui vuoi candidarti.\nCompila tutti i passaggi del modulo: la candidatura viene inviata allo staff e ai responsabili del settore, che ricevono una notifica.\n\nPuoi inviare una sola candidatura per bando alla volta.",
    imageUrl: `attachment://${bannerName}`,
    imageFirst: true,
    accentColor: null,
  });

  const select = new StringSelectMenuBuilder()
    .setCustomId("bando:open")
    .setPlaceholder("Seleziona il bando")
    .addOptions(
      configs.slice(0, 25).map((config) => ({
        label: `${config.emoji ? `${config.emoji} ` : ""}${config.label}`.slice(0, 100),
        description: RECRUITMENT_BANDI.find((bando) => bando.key === config.key)?.menuDescription
          ?? (config.description?.trim().slice(0, 100) || undefined),
        value: config.key,
      })),
    );
  container.addActionRowComponents(selectRow(select));

  const history = await textChannel.messages.fetch({ limit: 50 });
  const previous = history.filter(
    (message) => message.author.id === client.user?.id && hasComponentCustomId(message.components, "bando:open"),
  );
  const target = previous.find((message) => message.flags.has(MessageFlags.IsComponentsV2));
  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", bannerName), { name: bannerName })],
  };
  const sent = target ? await target.edit({ ...payload, attachments: [] }) : await textChannel.send(payload);
  if (!sent.pinned) await sent.pin().catch(() => null);

  await db.bandoConfig.updateMany({
    where: { id: { in: configs.map((config) => config.id) } },
    data: { panelChannelId: channel.id, panelMessageId: sent.id },
  });
  for (const message of previous.values()) {
    if (message.id !== sent.id) await message.delete();
  }
  await writeLog(client, {
    type: "STAFF",
    module: "bandi",
    action: "Pannello bandi pubblicato",
    description: `Pannello bandi pubblicato in #${textChannel.name} con ${configs.length} bandi attivi.`,
    meta: { channelId, messageId: sent.id },
  });
  return `Pannello bandi pubblicato (${configs.length} bandi)`;
}

/** Click sul menu: crea la bozza e apre il primo passaggio. */
export async function handleBandoSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  await startBando(interaction, interaction.values[0], true);
}

export async function startBando(interaction: StringSelectMenuInteraction | ButtonInteraction, key: string, preview = false): Promise<void> {
  const config = await db.bandoConfig.findUnique({ where: { key } });
  if (!config || !config.enabled) {
    await interaction.reply({ content: errorText("Questo bando non è più aperto."), ephemeral: true });
    return;
  }
  const questions = parseBandoQuestions(config.questions);
  if (questions.length === 0) {
    await interaction.reply({ content: errorText("Bando non configurato: contatta un amministratore."), ephemeral: true });
    return;
  }
  if (await db.application.findFirst({ where: { type: key, discordId: interaction.user.id, status: "PENDING" }, select: { id: true } })) {
    await interaction.reply(v2Ephemeral(panel({ description: errorText("Hai già una candidatura in attesa per questo bando."), accentColor: null })));
    return;
  }
  if (preview && isRecruitmentBando(key)) {
    const intro = panel({ title: errorText(`${config.emoji ?? ""} ${config.title}`), description: errorText(config.description), accentColor: null });
    intro.addActionRowComponents(buttonRow(new ButtonBuilder().setCustomId(`bando:start:${key}`).setLabel("Inizia candidatura").setStyle(ButtonStyle.Primary)));
    await interaction.reply(v2Ephemeral(intro));
    return;
  }
  await db.formDraft.deleteMany({ where: { discordId: interaction.user.id, formKey: `bando:${config.key}` } });
  const draft = await db.formDraft.create({
    data: { discordId: interaction.user.id, formKey: `bando:${config.key}`, data: {}, step: 0 },
  });
  await interaction.showModal(buildModal(config, draft.id, 0));
}

async function loadDraft(interaction: ModalSubmitInteraction | ButtonInteraction, draftId: string) {
  const draft = await db.formDraft.findUnique({ where: { id: draftId } });
  if (!draft || draft.discordId !== interaction.user.id || !draft.formKey.startsWith("bando:")) return null;
  const key = draft.formKey.replace(/^bando:/, "");
  const config = await db.bandoConfig.findUnique({ where: { key } });
  if (!config?.enabled) return null;
  return { draft, config, questions: parseBandoQuestions(config.questions) };
}

/** Invio di un passaggio del modulo. */
export async function handleBandoModal(interaction: ModalSubmitInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const draftId = parts[2] ?? "";
  const step = Number(parts[3] ?? 0);
  const loaded = await loadDraft(interaction, draftId);
  if (!loaded || loaded.draft.step !== step || !Number.isInteger(step)) {
    await interaction.reply({ content: errorText("Sessione scaduta: riapri il bando dal menu."), ephemeral: true });
    return;
  }
  const { draft, config, questions } = loaded;
  const groups = groupsOf(questions);
  const chunk = groups[step] ?? [];
  const answers = { ...((draft.data as DraftAnswers | null) ?? {}) };
  const missing: string[] = [];
  for (const question of chunk) {
    const value = interaction.fields.getTextInputValue(`q_${question.key}`.slice(0, 100)).trim();
    if (question.required && !value) missing.push(question.label);
    answers[question.key] = value;
  }
  if (missing.length > 0) {
    await interaction.reply({ content: errorText(`Compila i campi obbligatori: ${missing.join(", ")}.`), ephemeral: true });
    return;
  }

  const nextStep = step + 1;
  if (nextStep < groups.length) {
    const updated = await db.formDraft.updateMany({ where: { id: draft.id, step }, data: { data: answers, step: nextStep } });
    if (!updated.count) {
      await interaction.reply(v2Ephemeral(panel({ description: errorText("Questo passaggio è già stato inviato."), accentColor: null })));
      return;
    }
    await interaction.reply({
      content: `Passaggio ${step + 1} di ${groups.length} completato.`,
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`bando:next:${draft.id}:${nextStep}`)
            .setLabel(`Continua (${nextStep + 1}/${groups.length})`)
            .setStyle(ButtonStyle.Primary),
        ),
      ],
      ephemeral: true,
    });
    return;
  }

  await finalizeBando(interaction, draft.id, answers, config);
}

/** Pulsante Continua tra un passaggio e l'altro. */
export async function handleBandoNext(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const draftId = parts[2] ?? "";
  const step = Number(parts[3] ?? 0);
  const loaded = await loadDraft(interaction, draftId);
  if (!loaded || loaded.draft.step !== step || !Number.isInteger(step)) {
    await interaction.reply({ content: errorText("Sessione scaduta: riapri il bando dal menu."), ephemeral: true });
    return;
  }
  await interaction.showModal(buildModal(loaded.config, draftId, step));
}

function recruitmentPanel(config: BandoConfig) {
  const c = panel({ title: errorText(`${config.emoji ?? ""} ${config.title}`), description: errorText(config.description),
    imageUrl: "attachment://bandi-candidature.png", imageFirst: true, accentColor: null });
  c.addActionRowComponents(buttonRow(new ButtonBuilder().setCustomId(`bando:start:${config.key}`)
    .setLabel("Inizia candidatura").setStyle(ButtonStyle.Primary)));
  return c;
}

export async function publishRecruitment(client: Client) {
  const interview = await client.channels.fetch(STAFF_INTERVIEW_CHANNEL_ID);
  if (interview?.type !== ChannelType.GuildVoice || interview.guildId !== process.env.DISCORD_GUILD_ID) throw new Error("Vocale Attesa colloquio non valido.");
  await interview.permissionOverwrites.edit(interview.guild.roles.everyone, { ViewChannel: false, Connect: false });
  await interview.permissionOverwrites.edit(RECRUITMENT_CITIZEN_ROLE_ID, { ViewChannel: false, Connect: false });
  const staff = await db.bandoConfig.findUniqueOrThrow({ where: { key: "staff" } });
  for (const roleId of staff.roleIds) await interview.permissionOverwrites.edit(roleId, { ViewChannel: true, Connect: true });

  const links = [];
  for (const entry of RECRUITMENT_BANDI) {
    const config = await db.bandoConfig.findUniqueOrThrow({ where: { key: entry.key } });
    const channel = await client.channels.fetch(entry.panelChannelId);
    if (channel?.type !== ChannelType.GuildText || channel.guildId !== process.env.DISCORD_GUILD_ID) throw new Error(`Canale bando ${entry.label} non valido.`);
    const matches = (message: import("discord.js").Message) => message.author.id === client.user?.id && message.flags.has(MessageFlags.IsComponentsV2)
      && hasComponentCustomId(message.components, `bando:start:${config.key}`);
    const pins = await channel.messages.fetchPins();
    const target = pins.items.find(({ message }) => matches(message))?.message
      ?? (await channel.messages.fetch({ limit: 50 })).find(matches);
    const payload = {
      ...v2Message(recruitmentPanel(config)), allowedMentions: { parse: [] as [] },
      files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", "bandi-candidature.png"), { name: "bandi-candidature.png" })],
    };
    const sent = target ? await target.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    if (!sent.pinned) await sent.pin();
    links.push(sent.url);
  }
  return links.join(" · ");
}

function recruitmentReviewCard(application: Application, config: BandoConfig, mentionReviewers = false) {
  const status = { PENDING: "In attesa di valutazione", APPROVED: "Approvata", REJECTED: "Rifiutata" }[application.status];
  const c = panel({ title: errorText(`${config.emoji ?? ""} ${config.title}`),
    description: errorText(`Candidato: ${application.applicantName}\nDiscord ID: ${application.discordId ?? "—"}\nStato: ${status}`),
    accentColor: null });
  const answers = application.answers as DraftAnswers | null;
  for (const question of parseBandoQuestions(config.questions)) {
    const answer = answers?.[question.key];
    if (typeof answer === "string" && answer) c.addTextDisplayComponents(text(`${errorText(question.label)}\n${answer.slice(0, 1000)}`));
  }
  if (mentionReviewers && config.roleIds.length) c.addTextDisplayComponents(text(config.roleIds.map((id) => `<@&${id}>`).join(" ")));
  if (application.status === "PENDING") c.addActionRowComponents(buttonRow(
    new ButtonBuilder().setCustomId(`bando:approve:${application.id}`).setLabel("Approva").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`bando:reject:${application.id}`).setLabel("Rifiuta").setStyle(ButtonStyle.Danger),
  ));
  return c;
}

export async function syncRecruitmentOutcome(client: Client, applicationId: string, status: string, reviewedAt: string) {
  const application = await db.application.findUnique({ where: { id: applicationId }, include: { member: { select: { discordId: true } } } });
  if (!application || !isRecruitmentBando(application.type) || application.status !== status || application.reviewedAt?.toISOString() !== reviewedAt) {
    return "Esito candidatura superato.";
  }
  const config = await db.bandoConfig.findUniqueOrThrow({ where: { key: application.type } });
  const discordId = application.discordId ?? application.member?.discordId;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId || !discordId) throw new Error("Server o candidato Discord non configurato.");
  const guild = await client.guilds.fetch(guildId);
  if (application.type === "staff") {
    const voice = await guild.channels.fetch(STAFF_INTERVIEW_CHANNEL_ID);
    if (voice?.type !== ChannelType.GuildVoice) throw new Error("Vocale Attesa colloquio non disponibile.");
    const approved = await db.application.findFirst({
      where: { type: "staff", status: "APPROVED", OR: [{ discordId }, { member: { discordId } }] }, select: { id: true },
    });
    if (approved) {
      const candidate = await guild.members.fetch({ user: discordId, force: true });
      await voice.permissionOverwrites.edit(candidate, { ViewChannel: true, Connect: true }, { reason: "Candidatura Staff ammessa al colloquio" });
      const refreshed = await guild.channels.fetch(STAFF_INTERVIEW_CHANNEL_ID, { force: true });
      const permissions = refreshed?.permissionsFor(candidate);
      if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])) throw new Error("Accesso al vocale non confermato.");
    } else if (voice.permissionOverwrites.cache.has(discordId)) {
      await voice.permissionOverwrites.edit(discordId, { ViewChannel: null, Connect: null },
        { type: OverwriteType.Member, reason: "Candidatura Staff non più ammessa al colloquio" });
    }
  } else if (status === "APPROVED") {
    const candidate = await guild.members.fetch({ user: discordId, force: true });
    for (const roleId of config.grantRoleIds) {
      if (!candidate.roles.cache.has(roleId)) await candidate.roles.add(roleId, "Candidatura Streamer approvata");
    }
  }
  if (application.channelId && application.messageId) {
    const channel = await guild.channels.fetch(application.channelId).catch(() => null);
    if (channel?.type === ChannelType.GuildText) {
      const original = await channel.messages.fetch(application.messageId).catch(() => null);
      if (original && original.author.id === client.user?.id) {
        if (original.flags.has(MessageFlags.IsComponentsV2)) {
          await original.edit({ ...v2Message(recruitmentReviewCard(application, config)), allowedMentions: { parse: [] } });
        } else {
          await original.edit({ components: status === "PENDING" ? original.components : [] });
        }
      }
    }
  }
  if (status !== "PENDING") await notifyHub(client, {
    eventKey: `recruitment:${application.id}:${reviewedAt}`, discordId,
    title: `Candidatura ${config.label} ${status === "APPROVED" ? "approvata" : "rifiutata"}`,
    body: status !== "APPROVED" ? "La tua candidatura non è stata approvata."
      : application.type === "staff" ? `Puoi accedere al vocale <#${STAFF_INTERVIEW_CHANNEL_ID}>. Lo staff ti contatterà per il colloquio.`
        : "La tua candidatura Streamer è stata approvata.",
  });
  return "Esito candidatura e accessi sincronizzati.";
}

async function resolveCategoryId(client: Client, value: string | null): Promise<string | null> {
  if (!value) return null;
  const channel = await client.channels.fetch(value).catch(() => null);
  if (!channel) return null;
  if (channel.type === ChannelType.GuildCategory) return channel.id;
  return "parentId" in channel ? channel.parentId ?? null : null;
}

function pick(answers: DraftAnswers, keys: string[]): string {
  for (const key of keys) {
    const value = answers[key]?.trim();
    if (value) return value;
  }
  return "";
}

async function finalizeBando(
  interaction: ModalSubmitInteraction,
  draftId: string,
  answers: DraftAnswers,
  config: BandoConfig,
): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const applicant = pick(answers, ["nome_cognome", "nome_e_cognome", "nome", "nome_cognome_ic"]) || interaction.user.username;

  const application = await db.$transaction(async (tx) => {
    const lockKey = `bando:${config.key}:${interaction.user.id}`;
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
    const draft = await tx.formDraft.deleteMany({ where: { id: draftId, discordId: interaction.user.id, formKey: `bando:${config.key}` } });
    if (!draft.count || await tx.application.findFirst({ where: { type: config.key, discordId: interaction.user.id, status: "PENDING" }, select: { id: true } })) return null;
    const member = await tx.member.findUnique({ where: { discordId: interaction.user.id }, select: { id: true } });
    return tx.application.create({ data: {
      type: config.key, applicantName: applicant, discordId: interaction.user.id,
      memberId: member?.id, answers: json(answers), status: "PENDING",
    } });
  });
  if (!application) {
    await interaction.editReply({ content: errorText("Hai già inviato una candidatura o la sessione è scaduta.") });
    return;
  }

  const questions = parseBandoQuestions(config.questions);
  const embed = brandEmbed({
    title: `Candidatura · ${config.label}`,
    description: config.description || `Nuova candidatura per ${config.label}.`,
    fields: [
      { name: "Candidato", value: `<@${interaction.user.id}> · ${interaction.user.tag}`, inline: true },
      { name: "Stato", value: "In attesa di valutazione", inline: true },
      ...questions
        .filter((question) => answers[question.key])
        .slice(0, 20)
        .map((question) => ({
          name: question.label.slice(0, 100),
          value: answers[question.key].slice(0, 1024),
          inline: question.style !== "long",
        })),
    ],
    footer: `Riverside RP · ${config.label}`,
  });

  const content = [
    config.roleIds.length > 0 ? config.roleIds.map((roleId) => `<@&${roleId}>`).join(" ") : "",
    `Nuova candidatura **${config.label}** da ${interaction.user.tag}.`,
  ]
    .filter(Boolean)
    .join("\n");

  let delivered = false;
  const guild = interaction.guild;
  if (guild) {
    try {
      const categoryId = await resolveCategoryId(interaction.client, config.destinationChannelId);
      const channel = await guild.channels.create({
        name: `candidatura-${config.key}-${interaction.user.username}`
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, "-")
          .slice(0, 90),
        type: ChannelType.GuildText,
        parent: categoryId ?? undefined,
        topic: `Candidatura ${config.label} · ${interaction.user.tag}`,
        reason: `Candidatura ${config.label} di ${interaction.user.tag}`,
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
          ...config.roleIds.map((roleId) => ({
            id: roleId,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.SendMessages,
              PermissionFlagsBits.ReadMessageHistory,
            ],
          })),
        ],
      });

      const sent = isRecruitmentBando(config.key)
        ? await channel.send({ ...v2Message(recruitmentReviewCard(application, config, true)), allowedMentions: { parse: [], roles: config.roleIds } })
        : await (channel as TextChannel).send({
        content,
        embeds: [embed],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(`bando:approve:${application.id}`)
              .setLabel("Approva")
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId(`bando:reject:${application.id}`)
              .setLabel("Rifiuta")
              .setStyle(ButtonStyle.Danger),
          ),
        ],
        allowedMentions: { parse: [], roles: config.roleIds, users: [interaction.user.id] },
      });
      await db.application.update({
        where: { id: application.id },
        data: { channelId: channel.id, messageId: sent.id },
      });
      delivered = true;
    } catch (error) {
      console.error("[bandi] creazione canale candidatura fallita", error);
    }
  }

  await writeLog(interaction.client, {
    type: "STAFF",
    module: "bandi",
    action: "Candidatura inviata",
    description: `Candidatura ${config.label} inviata da ${interaction.user.tag}${delivered ? "" : " (consegna al canale non riuscita)"}.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: interaction.user.id,
    targetTag: interaction.user.tag,
    meta: { applicationId: application.id, bandiKey: config.key, delivered },
  });

  await interaction.editReply({
    content: delivered
      ? `Candidatura **${config.label}** inviata. Riceverai aggiornamenti in DM.`
      : errorText(`Candidatura ${config.label} registrata, ma la consegna allo staff non è riuscita: contatta un amministratore.`),
  });
  await interaction.user
    .send(v2Message(
        panel({
          title: `Candidatura ${config.label} inviata`,
          description: "La tua candidatura è stata registrata. Lo staff competente la valuterà e ti aggiornerà in privato.",
        }),
    ))
    .catch(() => null);
}

/** Approva/Rifiuta direttamente dal messaggio Discord. */
export async function handleBandoButton(interaction: ButtonInteraction): Promise<void> {
  const parts = interaction.customId.split(":");
  const action = parts[1];
  const applicationId = parts[2] ?? "";
  if (action !== "approve" && action !== "reject") return;

  const application = await db.application.findUnique({ where: { id: applicationId } });
  if (!application) {
    await interaction.reply({ content: errorText("Candidatura non trovata."), ephemeral: true });
    return;
  }
  const config = await db.bandoConfig.findUnique({ where: { key: application.type } });
  const member = interaction.guild
    ? await interaction.guild.members.fetch({ user: interaction.user.id, force: true }).catch(() => null)
    : null;
  // Solo il ruolo dedicato a quel bando può approvare o rifiutare.
  const allowed =
    Boolean(member) && (config?.roleIds ?? []).some((roleId) => member!.roles.cache.has(roleId));
  if (!allowed) {
    await interaction.reply({ content: errorText("Solo il ruolo dedicato a questo bando può valutare la candidatura."), ephemeral: true });
    return;
  }

  const status = action === "approve" ? "APPROVED" : "REJECTED";
  if (isRecruitmentBando(application.type) && member) {
    if (application.channelId !== interaction.channelId || application.messageId !== interaction.message.id) {
      await interaction.reply(v2Ephemeral(panel({ description: errorText("Usa il messaggio originale della candidatura."), accentColor: null })));
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      await reviewRecruitment(application.id, status, { discordId: member.id, tag: member.user.tag, roleIds: [...member.roles.cache.keys()] }, { pendingOnly: true });
      await interaction.editReply(v2Message(panel({ description: errorText("Esito registrato. Il bot sta sincronizzando accessi e notifiche."), accentColor: null })));
    } catch (error) {
      await interaction.editReply(v2Message(panel({ description: errorText(error instanceof Error ? error.message : "Operazione non riuscita."), accentColor: null })));
    }
    return;
  }
  const wasApproved = application.status === "APPROVED";
  await db.application.update({
    where: { id: application.id },
    data: { status, reviewedByTag: interaction.user.tag, reviewedAt: new Date() },
  });
  await writeLog(interaction.client, {
    type: "STAFF",
    module: "bandi",
    action: status === "APPROVED" ? "Candidatura approvata" : "Candidatura rifiutata",
    description: `${interaction.user.tag} ha ${status === "APPROVED" ? "approvato" : "rifiutato"} la candidatura ${config?.label ?? application.type} di ${application.applicantName}.`,
    actorId: interaction.user.id,
    actorTag: interaction.user.tag,
    targetId: application.discordId ?? undefined,
    meta: { applicationId: application.id, status },
  });

  const embed = brandEmbed({
    title: `Candidatura · ${config?.label ?? application.type}`,
    description: `Candidato: <@${application.discordId}> · ${application.applicantName}\nStato: **${status === "APPROVED" ? "Approvata" : "Rifiutata"}** da ${interaction.user.tag}.`,
    color: status === "APPROVED" ? 0x3f8f5f : 0xb4453c,
    footer: "Riverside RP · Bandi",
  });
  await interaction.update({ embeds: [embed], components: [] }).catch(() => null);

  if (status === "APPROVED" && !wasApproved && application.discordId && interaction.guild) {
    const candidate = await interaction.guild.members.fetch(application.discordId).catch(() => null);
    for (const roleId of config?.grantRoleIds ?? []) {
      if (!candidate || candidate.roles.cache.has(roleId)) continue;
      await candidate.roles
        .add(roleId, `Candidatura ${config?.label ?? application.type} approvata da ${interaction.user.tag}`)
        .catch(async (error) => {
          await writeLog(interaction.client, {
            type: "SYSTEM",
            module: "bandi",
            action: "Assegnazione ruolo bando fallita",
            description: `${application.applicantName}: ${error instanceof Error ? error.message : String(error)}`,
            targetId: application.discordId ?? undefined,
            outcome: "ERROR",
            meta: { roleId, applicationId: application.id },
          });
        });
    }
  }

  if (application.discordId) {
    const user = await interaction.client.users.fetch(application.discordId).catch(() => null);
    await user
      ?.send(
        v2Message(
          appendFooter(
            panel({
              title: `Candidatura ${config?.label ?? application.type}`,
              description:
                status === "APPROVED"
                  ? "La tua candidatura è stata **approvata**. Lo staff ti contatterà per i prossimi passaggi."
                  : "La tua candidatura è stata **rifiutata**. Puoi riprovare quando il bando verrà riaperto.",
              accentColor: status === "APPROVED" ? 0x3f8f5f : 0xb4453c,
            }),
            "Riverside RP · Bandi",
          ),
        ),
      )
      .catch(() => null);
  }
}
