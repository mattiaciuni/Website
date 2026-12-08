import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, FileUploadBuilder, LabelBuilder,
  MediaGalleryBuilder, MediaGalleryItemBuilder, MessageFlags, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type Client, type GuildMember, type ModalSubmitInteraction,
} from "discord.js";
import type { Prisma } from "@prisma/client";
import { db } from "../../lib/db";
import {
  steamProfileLink, WHITELIST_FORM_CHANNEL_ID, WHITELIST_FORUM_ID, WHITELIST_MANAGER_ROLE_ID,
  WHITELIST_POSTPONED_ROLE_ID, WHITELIST_REJECTED_ROLE_ID, WHITELIST_STAFF_PANEL_ID, WHITELIST_STAFF_ROLE_ID,
} from "../../lib/whitelist-discord";
import { resolveHubActor } from "../hub-access";
import {
  createWhitelistApplication, decideWhitelistApplication, getWhitelistSettings, recordVoiceVerification,
  VOICE_STATUS_LABELS, WHITELIST_STATUS_LABELS,
} from "../whitelist";
import { getAssistanceConfig } from "./assistance";
import { discordImage } from "./discord-images";
import { getVerificationConfig } from "./verification";
import { buttonRow, errorText, hasComponentCustomId, panel, subtext, text, v2Message } from "./ui";

type Interaction = ButtonInteraction | ModalSubmitInteraction;
type Application = Prisma.WhitelistApplicationGetPayload<{ include: { member: true } }>;
const color = 0xa855f7;
const allowedMentions = { parse: [] as [] };
const draftKey = "whitelist:discord";
const tags: Record<string, string> = { PENDING: "In attesa", IN_REVIEW: "In valutazione", INTERVIEW: "Colloquio", APPROVED: "Approvata", REJECTED: "Negata", POSTPONED: "Rimandata" };

function button(id: string, label: string, style = ButtonStyle.Secondary, emoji?: string) {
  const component = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  return emoji ? component.setEmoji(emoji) : component;
}

function field(id: string, label: string, max: number, options: { long?: boolean; optional?: boolean; value?: string } = {}) {
  const input = new TextInputBuilder().setCustomId(id).setLabel(label).setRequired(!options.optional).setMaxLength(max)
    .setStyle(options.long ? TextInputStyle.Paragraph : TextInputStyle.Short);
  if (options.value) input.setValue(options.value.slice(0, max));
  return new ActionRowBuilder<TextInputBuilder>().addComponents(input);
}

function upload(label: string, required: boolean) {
  return new LabelBuilder().setLabel(label).setFileUploadComponent(
    new FileUploadBuilder().setCustomId("proof").setRequired(required).setMinValues(required ? 1 : 0).setMaxValues(1),
  );
}

function card(title: string, body: string, accent: number | null = color) {
  return panel({ title: errorText(title), description: errorText(body), accentColor: accent });
}

async function response(interaction: Interaction, container: ReturnType<typeof card>) {
  const payload = { ...v2Message(container), allowedMentions };
  if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
  else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });
}

function readAnswer(row: unknown, key: string): string | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const value = (row as Record<string, unknown>)[key];
  return typeof value === "string" ? value : null;
}

function memberSteam(application: Application) {
  const url = readAnswer(application.answers, "steam");
  if (url && steamProfileLink(url)) return url;
  return /^\d{17}$/.test(application.member.steamId ?? "") ? `https://steamcommunity.com/profiles/${application.member.steamId}` : "Non registrato";
}

function candidate(app: Application) {
  return `Nome Discord: ${app.member.discordUsername ?? "Non registrato"}\nID Discord: ${app.member.discordId ?? "Non registrato"}\nLink Steam: ${memberSteam(app)}`;
}

function threadCard(app: Application) {
  const id = app.id.slice(-10).toUpperCase();
  const outcome = app.status === "APPROVED" ? "WHITELIST APPROVATE" : app.status === "REJECTED" ? "MODULO WHITELIST NEGATE"
    : app.status === "POSTPONED" ? "WHITELIST RIMANDATE" : "CANDIDATURA WHITELIST";
  const c = card(`${outcome} #${id}`, [
    candidate(app), `Stato: ${WHITELIST_STATUS_LABELS[app.status]}`,
    `Età: ${app.age ?? "Non registrata"} · Voce bianca: ${VOICE_STATUS_LABELS[app.voiceStatus] ?? app.voiceStatus}`,
    ...(app.reviewedByTag ? [`Operatore: ${app.reviewedByTag}`] : []),
    ...(app.rejectionReason ? [`Motivo: ${app.rejectionReason}`] : []),
    ...(app.postponeReason ? [`Motivo del rimando: ${app.postponeReason}`] : []),
    ...(app.retryAt ? [`Nuova richiesta da: <t:${Math.floor(app.retryAt.getTime() / 1000)}:F>`] : []),
    ...(app.status === "APPROVED" && !app.cmdMessageId ? ["Screen del CMD: da allegare in questo thread."] : []),
  ].join("\n"), app.status === "APPROVED" ? 0x22c55e : app.status === "REJECTED" ? 0xef4444 : color);
  const name = readAnswer(app.answers, "character");
  const goals = readAnswer(app.answers, "goals");
  c.addTextDisplayComponents(text(errorText([
    ...(name ? [`Nome personaggio: ${name}`] : []), `Background\n${app.background.slice(0, 1700)}`,
    ...(goals ? [`Obiettivi RP\n${goals.slice(0, 500)}`] : []),
  ].join("\n\n"))));
  if (app.status !== "APPROVED" && app.status !== "REJECTED") c.addActionRowComponents(buttonRow(
    button(`wl:s:approve:${app.id}`, "Approva", ButtonStyle.Success),
    button(`wl:s:reject:${app.id}`, "Nega", ButtonStyle.Danger),
    button(`wl:s:postpone:${app.id}`, "Rimanda"),
    button(`wl:s:voice:${app.id}`, "Voce bianca"),
  ));
  c.addActionRowComponents(buttonRow(button(`wl:s:attention:${app.id}`, "Attenziona", ButtonStyle.Secondary, "⚠️"),
    ...(app.status === "APPROVED" ? [button(`wl:s:cmd:${app.id}`, "Allega screen CMD", ButtonStyle.Secondary, "📎")] : [])));
  c.addTextDisplayComponents(subtext("RIVERSIDE HUB · DOSSIER WHITELIST"));
  return c;
}

export async function publishWhitelistPanels(client: Client) {
  const [form, staff, forum] = await Promise.all([WHITELIST_FORM_CHANNEL_ID, WHITELIST_STAFF_PANEL_ID, WHITELIST_FORUM_ID].map((id) => client.channels.fetch(id)));
  const guildId = process.env.DISCORD_GUILD_ID;
  if (form?.type !== ChannelType.GuildText || staff?.type !== ChannelType.GuildText || forum?.type !== ChannelType.GuildForum
    || form.guildId !== guildId || staff.guildId !== guildId || forum.guildId !== guildId) throw new Error("Canali whitelist non validi.");
  if (!forum.permissionOverwrites.cache.get(forum.guildId)?.deny.has(PermissionFlagsBits.ViewChannel)) {
    throw new Error("Il forum whitelist deve essere riservato allo staff prima di pubblicare.");
  }
  const existingTags = new Set(forum.availableTags.map((tag) => tag.name));
  const missing = [...Object.values(tags), "Attenzionata"].filter((name) => !existingTags.has(name));
  if (missing.length && forum.availableTags.length + missing.length <= 20) {
    await forum.setAvailableTags([...forum.availableTags, ...missing.map((name) => ({ name }))], "Organizzazione forum Whitelist Riverside");
  }
  await forum.permissionOverwrites.edit(WHITELIST_STAFF_ROLE_ID, {
    ViewChannel: true, ReadMessageHistory: true, SendMessagesInThreads: true,
  }, { reason: "Dossier whitelist: lo staff può leggere e rispondere nei thread" });
  for (const roleId of [WHITELIST_REJECTED_ROLE_ID, WHITELIST_POSTPONED_ROLE_ID]) {
    await form.permissionOverwrites.edit(roleId, { ViewChannel: true, ReadMessageHistory: true, SendMessages: false },
      { reason: "Consente una nuova candidatura quando prevista dal flusso whitelist" });
  }
  const banner = "modulo-whitelist.png";
  const applicant = panel({
    title: errorText("RIVERSIDE WHITELIST"),
    description: errorText("Completa la candidatura in due passaggi: dati del candidato e background. Lo staff valuterà la richiesta in privato."),
    imageUrl: `attachment://${banner}`, imageFirst: true, accentColor: null,
  });
  applicant.addActionRowComponents(buttonRow(button("wl:start", "Inizia candidatura", ButtonStyle.Primary, "📋")));
  const operation = card("WHITELIST CONTROL", "Apri la coda delle candidature. Ogni pratica ha un thread nel forum riservato allo staff.");
  operation.addActionRowComponents(buttonRow(button("wl:queue", "Pratiche da valutare", ButtonStyle.Primary, "📂")));
  const published = [];
  for (const [channel, c, id] of [[form, applicant, "wl:start"], [staff, operation, "wl:queue"]] as const) {
    const history = await channel.messages.fetch({ limit: 50 });
    const original = history.find((message) => message.author.id === client.user?.id
      && message.flags.has(MessageFlags.IsComponentsV2) && hasComponentCustomId(message.components, id));
    const payload = {
      ...v2Message(c), allowedMentions,
      ...(id === "wl:start" ? { files: [new AttachmentBuilder(path.join(process.cwd(), "public", "panels", banner), { name: banner })] } : {}),
    };
    const message = original ? await original.edit({ ...payload, attachments: [] }) : await channel.send(payload);
    if (!message.pinned) await message.pin();
    published.push(message.url);
  }
  return published.join(" · ");
}

export async function syncWhitelistThread(client: Client, applicationId: string): Promise<string> {
  const application = await db.whitelistApplication.findUnique({ where: { id: applicationId }, include: { member: true } });
  if (!application?.member.discordId) throw new Error("Candidatura senza profilo Discord.");
  const forum = await client.channels.fetch(WHITELIST_FORUM_ID);
  if (forum?.type !== ChannelType.GuildForum || forum.guildId !== process.env.DISCORD_GUILD_ID
    || !forum.permissionOverwrites.cache.get(forum.guildId)?.deny.has(PermissionFlagsBits.ViewChannel)) {
    throw new Error("Il forum whitelist non è riservato allo staff o non è disponibile.");
  }
  const marker = `WL · ${application.id.slice(-10).toUpperCase()}`;
  const payload = { ...v2Message(threadCard(application)), allowedMentions };
  const tag = forum.availableTags.find((entry) => entry.name === tags[application.status]);
  // La coda esegue un comando alla volta. Il nome deterministico permette di recuperare una creazione interrotta.
  const existing = application.discordThreadId ? await client.channels.fetch(application.discordThreadId)
    : (await forum.threads.fetchActive()).threads.find((thread) => thread.ownerId === client.user?.id && thread.name === marker);
  if (!existing && application.discordThreadId) throw new Error("Il thread originale non è più disponibile.");
  if (existing && (!existing.isThread() || existing.parentId !== forum.id)) throw new Error("Il thread non appartiene al forum whitelist.");
  const thread = existing ?? await forum.threads.create({
    name: marker, message: payload, appliedTags: tag ? [tag.id] : undefined, reason: "Candidatura whitelist Riverside",
  });
  if (!thread.isThread()) throw new Error("Thread non valido.");
  if (!application.discordThreadId) await db.whitelistApplication.update({ where: { id: application.id }, data: { discordThreadId: thread.id } });
  if (existing) {
    if (thread.archived) await thread.setArchived(false, "Sincronizzazione esito whitelist");
    const starter = await thread.fetchStarterMessage();
    if (!starter || starter.author.id !== client.user?.id) throw new Error("Riepilogo originale del thread non disponibile.");
    await starter.edit(payload);
    if (tag) {
      const stateTags = new Set(forum.availableTags.filter((entry) => Object.values(tags).includes(entry.name)).map((entry) => entry.id));
      const next = [...thread.appliedTags.filter((id) => !stateTags.has(id)).slice(0, 4), tag.id];
      if (thread.appliedTags.join() !== next.join()) await thread.setAppliedTags(next);
    }
  }
  return `Dossier whitelist: ${thread.url}`;
}

async function currentMember(interaction: Interaction): Promise<GuildMember> {
  if (!interaction.guild || interaction.guildId !== process.env.DISCORD_GUILD_ID) throw new Error("Modulo disponibile solo nel server Riverside.");
  return interaction.guild.members.fetch({ user: interaction.user.id, force: true });
}

const staffPermissions: Record<string, string> = {
  approve: "site.whitelist.approve", reject: "site.whitelist.reject", postpone: "site.whitelist.postpone",
  voice: "site.whitelist.voice", attention: "site.citizens.attention", cmd: "site.whitelist.approve", queue: "site.whitelist.view",
};

async function authorize(interaction: Interaction, action: string) {
  const member = await currentMember(interaction);
  const permission = staffPermissions[action];
  if (!permission || member.user.bot) throw new Error("Operazione whitelist non autorizzata.");
  const [forum, config, actor, deny] = await Promise.all([
    member.guild.channels.fetch(WHITELIST_FORUM_ID), getAssistanceConfig(),
    resolveHubActor(member.id, [...member.roles.cache.keys()], permission.startsWith("site.citizens.") ? "site.citizens." : "site.whitelist."),
    db.permissionOverride.findFirst({ where: { member: { discordId: member.id }, permission, effect: "DENY" }, select: { id: true } }),
  ]);
  const qualified = member.roles.cache.has(WHITELIST_MANAGER_ROLE_ID) || config.ownerRoleIds.some((id) => member.roles.cache.has(id))
    || actor.permissions.has(permission) || (action === "queue" && member.roles.cache.has(WHITELIST_STAFF_ROLE_ID));
  if (deny || !qualified || forum?.type !== ChannelType.GuildForum
    || !forum.permissionsFor(member).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory])) {
    throw new Error("Non hai l’autorizzazione necessaria per questa operazione whitelist.");
  }
  return member;
}

async function getDraft(id: string, userId: string) {
  const draft = await db.formDraft.findFirst({
    where: { id, discordId: userId, formKey: draftKey, step: 1, createdAt: { gte: new Date(Date.now() - 30 * 60_000) } },
  });
  if (!draft) throw new Error("Sessione scaduta. Riapri il modulo whitelist.");
  return draft;
}

async function reviewAction(interaction: Interaction, stage: string, action: string, id: string) {
  const member = await authorize(interaction, action);
  const app = await db.whitelistApplication.findFirst({ where: { id, discordThreadId: interaction.channelId }, include: { member: true } });
  const thread = interaction.channel;
  if (!app || !thread?.isThread() || thread.parentId !== WHITELIST_FORUM_ID) throw new Error("Pratica whitelist non accessibile.");
  if (app.member.discordId === member.id) throw new Error("Non puoi valutare la tua candidatura.");
  if (stage === "s" && interaction.isButton()) {
    const modal = new ModalBuilder().setCustomId(`wl:d:${action}:${id}`);
    switch (action) {
      case "approve":
        modal.setTitle("Conferma approvazione").addComponents(field("reason", "Nota interna (facoltativa)", 350, { long: true, optional: true }));
        break;
      case "reject":
        modal.setTitle("Nega whitelist").addComponents(field("reason", "Motivo della negazione", 500, { long: true }));
        break;
      case "postpone":
        modal.setTitle("Rimanda whitelist").addComponents(field("reason", "Motivo del rimando", 500, { long: true }),
          field("hours", "Ore di attesa (facoltativo)", 3, { optional: true }),
          field("topics", "Argomenti da ripassare", 500, { long: true, optional: true }));
        break;
      case "voice":
        modal.setTitle("Esito voce bianca").addComponents(field("voice", "Esito: Superata o Non superata", 18),
          field("reason", "Motivo (obbligatorio se non superata)", 500, { long: true, optional: true }));
        break;
      case "attention":
        modal.setTitle("Attenziona whitelist").addComponents(field("reason", "Motivo", 600, { long: true }))
          .addLabelComponents(upload("Eventuali screen e prove", false));
        break;
      case "cmd":
        if (app.status !== "APPROVED") throw new Error("Lo screen CMD si allega a una candidatura approvata.");
        modal.setTitle("Allega screen del CMD").addLabelComponents(upload("Screen del CMD", true));
        break;
      default: throw new Error("Operazione sconosciuta.");
    }
    await interaction.showModal(modal);
    return;
  }
  if (stage !== "d" || !interaction.isModalSubmit()) throw new Error("Operazione non valida.");
  const actor = { displayName: member.displayName, discordId: member.id };
  const reason = action !== "cmd" ? interaction.fields.getTextInputValue("reason").trim() : "";
  if (action === "approve" || action === "reject" || action === "postpone") {
    const hours = action === "postpone" ? interaction.fields.getTextInputValue("hours").trim() : "";
    if (hours && !/^\d{1,3}$/.test(hours)) throw new Error("Inserisci un numero di ore valido.");
    await decideWhitelistApplication({
      applicationId: id, decision: action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : "POSTPONED",
      actor, actorTag: member.user.tag, fromDiscord: true, notes: action === "approve" ? reason : undefined,
      rejectionReason: action === "reject" ? reason : undefined, postponeReason: action === "postpone" ? reason : undefined,
      postponeHours: hours ? Number(hours) : null,
      postponeTopics: action === "postpone" ? interaction.fields.getTextInputValue("topics").trim() : undefined,
    });
  } else if (action === "voice") {
    const value = interaction.fields.getTextInputValue("voice").trim().toLowerCase();
    if (value !== "superata" && value !== "non superata") throw new Error("Usa Superata o Non superata.");
    await recordVoiceVerification({ applicationId: id, status: value === "superata" ? "PASSED" : "FAILED",
      actor, actorTag: member.user.tag, notes: reason, failReason: reason, fromDiscord: true });
  } else if (action === "attention" || action === "cmd") {
    if (action === "cmd" && app.status !== "APPROVED") throw new Error("Pratica non approvata.");
    if (action === "attention" && !reason) throw new Error("Indica il motivo dell’attenzione.");
    const attachment = interaction.fields.getUploadedFiles("proof")?.first();
    if (action === "cmd" && !attachment) throw new Error("Allega lo screen del CMD.");
    const file = attachment ? await discordImage(attachment, "screen-whitelist") : null;
    const title = action === "cmd" ? "SCREEN CMD · WHITELIST APPROVATE" : "ATTENZIONATI WHITELIST";
    const screen = card(`${title} #${id.slice(-10).toUpperCase()}`,
      `${action === "cmd" ? `ID Discord: ${app.member.discordId ?? "—"}\nLink Steam: ${memberSteam(app)}\nScreen del CMD: allegato` : `${candidate(app)}\nMotivo: ${reason}\nEventuali screen e prove: ${file ? "allegati" : "non allegate"}\n<@&${WHITELIST_STAFF_ROLE_ID}>`}`,
      action === "cmd" ? 0x22c55e : 0xf59e0b);
    if (file) screen.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(
      new MediaGalleryItemBuilder().setURL(`attachment://${file.name}`),
    ));
    const sent = await thread.send({
      ...v2Message(screen), files: file ? [file] : [],
      allowedMentions: action === "attention" ? { roles: [WHITELIST_STAFF_ROLE_ID] } : allowedMentions,
      nonce: interaction.id.slice(-24), enforceNonce: true,
    });
    await db.$transaction(async (tx) => {
      if (action === "cmd") await tx.whitelistApplication.update({ where: { id }, data: { cmdMessageId: sent.id } });
      else await tx.citizenAttention.create({ data: {
        memberId: app.memberId, category: "WHITELIST", status: "ATTENTION", reason,
        evidence: sent.url, createdByTag: member.user.tag,
      } });
      await tx.logEntry.create({ data: {
        eventId: randomUUID(), type: "STAFF", module: "whitelist", action: title, description: `Operazione registrata nel dossier ${id}.`,
        actorId: member.id, actorTag: member.user.tag, targetId: app.member.discordId,
        meta: { applicationId: id, threadId: thread.id, messageId: sent.id, origin: "discord" },
      } });
    });
    if (action === "attention" && thread.parent?.type === ChannelType.GuildForum) {
      const tag = thread.parent.availableTags.find((entry) => entry.name === "Attenzionata");
      if (tag && !thread.appliedTags.includes(tag.id) && thread.appliedTags.length < 5) await thread.setAppliedTags([...thread.appliedTags, tag.id]);
    }
    if (action === "cmd") await syncWhitelistThread(interaction.client, id);
  }
  await response(interaction, card("OPERAZIONE REGISTRATA", "La pratica è aggiornata anche nel pannello web.", 0x22c55e));
}

export async function handleWhitelistDiscord(interaction: Interaction) {
  const [, stage, action, id] = interaction.customId.split(":");
  try {
    if (interaction.isModalSubmit() || stage === "queue") await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    if (stage === "s" || stage === "d") {
      await reviewAction(interaction, stage, action ?? "", id ?? "");
      return;
    }
    if (stage === "queue") {
      await authorize(interaction, "queue");
      const rows = await db.whitelistApplication.findMany({
        where: { status: { in: ["PENDING", "IN_REVIEW", "INTERVIEW", "POSTPONED"] }, discordThreadId: { not: null } },
        orderBy: { createdAt: "asc" }, take: 8, select: { id: true, discordThreadId: true, status: true },
      });
      const c = card("PRATICHE DA VALUTARE", rows.length ? rows.map((row) =>
        `#${row.id.slice(-10).toUpperCase()} · ${WHITELIST_STATUS_LABELS[row.status]}`).join("\n") : "Nessuna candidatura in coda.");
      for (let i = 0; i < rows.length; i += 4) c.addActionRowComponents(buttonRow(...rows.slice(i, i + 4).map((row) =>
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(`Apri #${row.id.slice(-10).toUpperCase()}`)
          .setURL(`https://discord.com/channels/${interaction.guildId}/${row.discordThreadId}`))));
      await response(interaction, c);
      return;
    }
    const member = await currentMember(interaction);
    const profile = await db.member.findUnique({ where: { discordId: member.id } });
    const cfg = await getVerificationConfig();
    if (!profile || profile.verificationStatus !== "VERIFIED" || (cfg.verifiedRoleId && !member.roles.cache.has(cfg.verifiedRoleId))) {
      throw new Error("Completa la verifica Discord prima di inviare la candidatura.");
    }
    if (profile.whitelistStatus === "APPROVED") throw new Error("La tua whitelist è già approvata.");
    if (stage === "start" && interaction.isButton()) {
      const settings = await getWhitelistSettings();
      const modal = new ModalBuilder().setCustomId("wl:identity").setTitle(`Whitelist · 1/2 · Minimo ${settings.minAge} anni`)
        .addComponents(field("age", "Età reale", 3, { value: profile.declaredAge?.toString() }),
          field("steam", "Link al tuo profilo Steam", 150, { value: /^\d{17}$/.test(profile.steamId ?? "") ? `https://steamcommunity.com/profiles/${profile.steamId}` : undefined }),
          field("character", "Nome e cognome del personaggio", 100, { value: [profile.icFirstName, profile.icLastName].filter(Boolean).join(" ") }));
      await interaction.showModal(modal);
    } else if (stage === "identity" && interaction.isModalSubmit()) {
      const age = Number(interaction.fields.getTextInputValue("age").trim());
      const steam = steamProfileLink(interaction.fields.getTextInputValue("steam"));
      const character = interaction.fields.getTextInputValue("character").trim();
      if (!Number.isInteger(age) || age < 1 || age > 120 || !steam || !character) throw new Error("Controlla età, nome e link HTTPS del profilo Steam.");
      await db.formDraft.deleteMany({ where: { discordId: member.id, formKey: draftKey, createdAt: { lt: new Date(Date.now() - 30 * 60_000) } } });
      const draft = await db.formDraft.create({ data: { discordId: member.id, formKey: draftKey, step: 1, data: { age, steam, character } } });
      const c = card("PASSAGGIO 1 DI 2", "Dati salvati. Continua con il background del personaggio.");
      c.addActionRowComponents(buttonRow(button(`wl:continue:${draft.id}`, "Continua", ButtonStyle.Primary)));
      await response(interaction, c);
    } else if (stage === "continue" && interaction.isButton()) {
      const draft = await getDraft(action ?? "", member.id);
      await interaction.showModal(new ModalBuilder().setCustomId(`wl:finish:${draft.id}`).setTitle("Whitelist · 2/2 · Background")
        .addComponents(field("background", "Storia del personaggio", 1700, { long: true }),
          field("goals", "Obiettivi del personaggio", 500, { long: true, optional: true })));
    } else if (stage === "finish" && interaction.isModalSubmit()) {
      const draft = await getDraft(action ?? "", member.id);
      const details = draft.data as { age?: number; steam?: string; character?: string };
      const background = interaction.fields.getTextInputValue("background").trim();
      if (!background || !details.age || !details.steam || !details.character) throw new Error("Completa tutti i dati obbligatori.");
      const result = await createWhitelistApplication({
        memberId: profile.id, background, age: details.age, selfService: true, actor: { displayName: member.displayName, discordId: member.id },
        answers: { steam: details.steam, character: details.character, goals: interaction.fields.getTextInputValue("goals").trim(), source: "discord" },
      });
      await db.formDraft.deleteMany({ where: { id: draft.id, discordId: member.id } });
      await response(interaction, card(result.autoRejected ? "WHITELIST NON APPROVATA" : "CANDIDATURA REGISTRATA",
        result.autoRejected ? "La richiesta non soddisfa il requisito di età minima." : `Pratica #${result.applicationId.slice(-10).toUpperCase()} registrata. Lo staff la valuterà nel suo forum riservato.`, result.autoRejected ? 0xef4444 : 0x22c55e));
    }
  } catch (error) {
    const message = error instanceof Error && !error.name.startsWith("Prisma")
      ? error.message : "Operazione non completata. Riprova tra poco.";
    await response(interaction, card("OPERAZIONE NON COMPLETATA", message, 0xef4444));
  }
}
