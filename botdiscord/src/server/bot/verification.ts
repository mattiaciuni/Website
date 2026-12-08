import type { ButtonInteraction, Client, GuildMember, Message } from "discord.js";
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  type TextChannel,
} from "discord.js";
import path from "node:path";
import { db } from "../../lib/db";
import { WHITELIST_POSTPONED_ROLE_ID, WHITELIST_REJECTED_ROLE_ID } from "../../lib/whitelist-discord";
import { writeLog, withRetry } from "./logger";
import { upsertMemberFromDiscord } from "./members";
import { runAutomations } from "./automations";
import { brandName, getWelcomeConfig } from "./config";
import { appendFooter, buttonRow, errorText, hasComponentCustomId, panel, v2Message } from "./ui";
import { notifyHub } from "./hub-notifications";

export type VerificationRequirements = {
  minAccountAgeDays?: number;
  requireAvatar?: boolean;
};

export type VerificationConfigView = {
  enabled: boolean;
  unverifiedRoleId: string | null;
  verifiedRoleId: string | null;
  awaitingWhitelistRoleId: string | null;
  whitelistRoleId: string | null;
  initialRoleIds: string[];
  removeUnverifiedOnVerify: boolean;
  restoreOnRejoin: boolean;
  restoreExcludedRoleIds: string[];
  requirements: VerificationRequirements;
};

/** Configurazione con fallback sulle variabili d'ambiente già impostate. */
export async function getVerificationConfig(): Promise<VerificationConfigView> {
  const row = await db.verificationConfig.findUnique({ where: { id: "main" } }).catch(() => null);
  return {
    enabled: row?.enabled ?? true,
    unverifiedRoleId: row?.unverifiedRoleId ?? process.env.UNVERIFIED_ROLE_ID ?? null,
    verifiedRoleId: row?.verifiedRoleId ?? process.env.VERIFIED_ROLE_ID ?? null,
    awaitingWhitelistRoleId: row?.awaitingWhitelistRoleId ?? process.env.AWAITING_WHITELIST_ROLE_ID ?? null,
    whitelistRoleId: row?.whitelistRoleId ?? process.env.WHITELIST_ROLE_ID ?? null,
    initialRoleIds: row?.initialRoleIds ?? [],
    removeUnverifiedOnVerify: row?.removeUnverifiedOnVerify ?? true,
    restoreOnRejoin: row?.restoreOnRejoin ?? true,
    restoreExcludedRoleIds: row?.restoreExcludedRoleIds ?? [],
    requirements: (row?.requirements as VerificationRequirements | null) ?? {},
  };
}

function specialRoles(config: VerificationConfigView): Set<string> {
  return new Set(
    [config.unverifiedRoleId, config.verifiedRoleId, config.awaitingWhitelistRoleId, config.whitelistRoleId].filter(
      (roleId): roleId is string => Boolean(roleId),
    ),
  );
}

async function grant(
  client: Client,
  member: GuildMember,
  roleId: string | null,
  reason: string,
  label: string,
): Promise<boolean> {
  if (!roleId) return false;
  if (member.roles.cache.has(roleId)) return false;
  try {
    await withRetry(() => member.roles.add(roleId, reason), { label, attempts: 3 });
    return true;
  } catch (error) {
    await writeLog(client, {
      type: "SYSTEM",
      module: "verification",
      action: "Assegnazione ruolo fallita",
      description: `${label}: ${error instanceof Error ? error.message : String(error)}`,
      targetId: member.id,
      targetTag: member.user.tag,
      outcome: "ERROR",
      meta: { roleId },
    });
    return false;
  }
}

async function revoke(
  client: Client,
  member: GuildMember,
  roleId: string | null,
  reason: string,
  label: string,
): Promise<boolean> {
  if (!roleId) return false;
  if (!member.roles.cache.has(roleId)) return false;
  try {
    await withRetry(() => member.roles.remove(roleId, reason), { label, attempts: 3 });
    return true;
  } catch (error) {
    await writeLog(client, {
      type: "SYSTEM",
      module: "verification",
      action: "Rimozione ruolo fallita",
      description: `${label}: ${error instanceof Error ? error.message : String(error)}`,
      targetId: member.id,
      targetTag: member.user.tag,
      outcome: "ERROR",
      meta: { roleId },
    });
    return false;
  }
}

async function saveRoleSnapshot(member: GuildMember): Promise<void> {
  const roleIds = [...member.roles.cache.keys()].filter((roleId) => roleId !== member.guild.id);
  await db.member
    .upsert({
      where: { discordId: member.id },
      create: {
        discordId: member.id,
        discordUsername: member.user.username,
        discordRoleIds: roleIds,
      },
      update: { discordRoleIds: roleIds },
    })
    .catch(() => null);
}

function checkRequirements(member: GuildMember, requirements: VerificationRequirements): string | null {
  if (requirements.minAccountAgeDays && requirements.minAccountAgeDays > 0) {
    const ageDays = (Date.now() - member.user.createdTimestamp) / 86_400_000;
    if (ageDays < requirements.minAccountAgeDays) {
      return `Il tuo account Discord deve avere almeno ${requirements.minAccountAgeDays} giorni.`;
    }
  }
  if (requirements.requireAvatar && !member.user.avatar) {
    return "Imposta un'immagine profilo Discord prima di verificarti.";
  }
  return null;
}

/** Ripristina i ruoli salvati applicando esclusioni e regole configurate. */
async function restoreRoles(
  client: Client,
  member: GuildMember,
  profile: { lastRoleIds: string[]; whitelistStatus: string; verifiedAt?: Date | null },
  config: VerificationConfigView,
  forceApproved = false,
): Promise<{ restored: string[]; unavailable: string[]; skipped: string[] }> {
  const restored: string[] = [];
  const unavailable: string[] = [];
  const skipped: string[] = [];
  if (!config.restoreOnRejoin) return { restored, unavailable, skipped };

  const [rules, snapshots] = await Promise.all([
    db.roleRestoreRule.findMany().catch(() => []),
    db.discordRoleSnapshot.findMany().catch(() => []),
  ]);
  const modes = new Map(rules.map((rule) => [rule.roleId, rule.mode]));
  const names = new Map(snapshots.map((role) => [role.roleId, role.name]));
  const excluded = specialRoles(config);
  for (const roleId of config.restoreExcludedRoleIds) excluded.add(roleId);

  for (const roleId of profile.lastRoleIds) {
    if (!member.guild.roles.cache.has(roleId)) {
      unavailable.push(roleId);
      continue;
    }
    if (excluded.has(roleId)) continue;
    const name = names.get(roleId) ?? roleId;
    const configuredMode = modes.get(roleId);
    const punitive = /(timeout|mute|jail|prigione|ban|warn|sospes|punit|temporan|scadut|muted)/i.test(name);
    const mode = configuredMode ?? (punitive ? "NEVER" : "ALWAYS");
    if (mode === "NEVER" || (mode === "APPROVAL" && !forceApproved)) {
      skipped.push(roleId);
      continue;
    }
    if (mode === "VERIFIED" && !profile.verifiedAt) {
      skipped.push(roleId);
      continue;
    }
    if (member.roles.cache.has(roleId)) continue;
    if (await grant(client, member, roleId, "Ripristino ruoli al rientro", "ripristino ruolo")) restored.push(roleId);
  }

  if (config.verifiedRoleId) {
    await grant(client, member, config.verifiedRoleId, "Ripristino verifica", "ripristino VERIFIED");
  }
  if (profile.whitelistStatus === "APPROVED" && config.whitelistRoleId) {
    await grant(client, member, config.whitelistRoleId, "Ripristino whitelist", "ripristino whitelist");
    await revoke(client, member, config.awaitingWhitelistRoleId, "Whitelist già approvata", "rimozione ATTESA WHITELIST");
  } else {
    await grant(
      client,
      member,
      config.awaitingWhitelistRoleId,
      "Ripristino attesa whitelist",
      "ripristino ATTESA WHITELIST",
    );
  }
  await revoke(client, member, config.unverifiedRoleId, "Account già verificato", "rimozione UNVERIFIED");

  await writeLog(client, {
    type: "USER",
    module: "verification",
    action: "Ruoli ripristinati al rientro",
    description: `${member.user.tag} è rientrato: ${restored.length} ruoli ripristinati, ${skipped.length} rimandati a verifica/approvazione, ${unavailable.length} non più disponibili.`,
    targetId: member.id,
    targetTag: member.user.tag,
    meta: {
      restored,
      restoredNames: restored.map((roleId) => names.get(roleId) ?? roleId),
      skipped,
      skippedNames: skipped.map((roleId) => names.get(roleId) ?? roleId),
      unavailable,
      unavailableNames: unavailable.map((roleId) => names.get(roleId) ?? roleId),
      lastRoleIds: profile.lastRoleIds,
    },
  });
  return { restored, unavailable, skipped };
}

/** Ripristino manuale dal pannello: usa lo stesso storico e le stesse regole. */
export async function restoreMemberRolesNow(client: Client, discordId: string): Promise<string> {
  const profile = await db.member.findUnique({ where: { discordId } });
  if (!profile) throw new Error("Profilo cittadino non trovato.");
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const member = await guild.members.fetch(discordId).catch(() => null);
  if (!member) throw new Error("Utente non presente nel server");
  const config = await getVerificationConfig();
  const result = await restoreRoles(client, member, profile, config, true);
  await saveRoleSnapshot(member);
  return `Ripristinati ${result.restored.length} ruoli; ${result.skipped.length} esclusi; ${result.unavailable.length} non disponibili.`;
}

/** Revoca mirata dei ruoli ripristinati per annullare un ripristino errato. */
export async function revokeMemberRoles(client: Client, discordId: string, roleIds: string[]): Promise<string> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const member = await guild.members.fetch(discordId).catch(() => null);
  if (!member) throw new Error("Utente non presente nel server");
  let removed = 0;
  for (const roleId of roleIds) {
    if (await revoke(client, member, roleId, "Annullamento ripristino ruoli", "revoca ripristino")) removed += 1;
  }
  await saveRoleSnapshot(member);
  return `Rimossi ${removed} ruoli.`;
}

/** Ingresso nel server: UNVERIFIED per i nuovi, ripristino per chi ha già verificato. */
export async function handleJoinVerification(client: Client, member: GuildMember): Promise<void> {
  if (member.user.bot) return;
  const config = await getVerificationConfig();
  const memberId = await upsertMemberFromDiscord(member).catch(() => null);
  const profile = memberId ? await db.member.findUnique({ where: { id: memberId } }) : null;

  await writeLog(client, {
    type: "USER",
    module: "verification",
    action: "Nuovo ingresso nel server",
    description: `${member.user.tag} è entrato nel server.`,
    targetId: member.id,
    targetTag: member.user.tag,
    meta: { memberId },
  });

  if (!config.enabled) return;

  const alreadyVerified = Boolean(profile?.verifiedAt) || profile?.verificationStatus === "VERIFIED";
  if (alreadyVerified && profile) {
    await restoreRoles(client, member, profile, config);
    await saveRoleSnapshot(member);
    return;
  }

  if (config.unverifiedRoleId) {
    const granted = await grant(client, member, config.unverifiedRoleId, "Verifica Discord richiesta", "UNVERIFIED");
    if (granted) {
      await writeLog(client, {
        type: "USER",
        module: "verification",
        action: "Ruolo UNVERIFIED assegnato",
        description: `${member.user.tag} ha ricevuto UNVERIFIED: accesso limitato fino alla verifica.`,
        targetId: member.id,
        targetTag: member.user.tag,
        meta: { roleId: config.unverifiedRoleId },
      });
    }
  }

  for (const roleId of config.initialRoleIds) {
    if (specialRoles(config).has(roleId)) continue;
    await grant(client, member, roleId, "Ruolo iniziale nuovo utente", "ruolo iniziale");
  }

  if (memberId) {
    await db.member
      .update({ where: { id: memberId }, data: { unverifiedAt: new Date(), verificationStatus: "NONE" } })
      .catch(() => null);
    await runAutomations(client, "MEMBER_JOIN", { discordId: member.id, memberId, values: { memberId } });
  }

  await saveRoleSnapshot(member);
}

/** Uscita dal server: conserva i ruoli per il ripristino al rientro. */
export async function handleLeaveVerification(
  client: Client,
  member: { id: string; tag?: string | null; roleIds: string[] },
): Promise<void> {
  const profile = await db.member.findUnique({ where: { discordId: member.id } });
  if (profile) {
    await db.member
      .update({
        where: { id: profile.id },
        data: { lastRoleIds: member.roleIds, discordRoleIds: member.roleIds, leftAt: new Date() },
      })
      .catch(() => null);
  }
  await writeLog(client, {
    type: "USER",
    module: "verification",
    action: "Uscita dal server",
    description: `${member.tag ?? member.id} ha lasciato il server: ruoli salvati per il rientro (${member.roleIds.length}).`,
    targetId: member.id,
    targetTag: member.tag ?? member.id,
    meta: { roleIds: member.roleIds },
  });
}

/** Verifica completa: requisiti, rimozione UNVERIFIED, VERIFIED e ATTESA WHITELIST. */
export async function verifyMember(
  client: Client,
  member: GuildMember,
  actorTag: string,
): Promise<{ already: boolean; assigned: string[]; removed: string[] }> {
  const config = await getVerificationConfig();
  if (!config.enabled) throw new Error("Il sistema di verifica è disattivato.");
  if (!config.verifiedRoleId) throw new Error("Ruolo VERIFIED non configurato.");

  const memberId = await upsertMemberFromDiscord(member);
  const profile = await db.member.findUnique({ where: { id: memberId } });
  if (profile?.verifiedAt) {
    await grant(client, member, config.verifiedRoleId, "Verifica già completata", "VERIFIED");
    await grant(client, member, config.awaitingWhitelistRoleId, "Attesa whitelist", "ATTESA WHITELIST");
    await saveRoleSnapshot(member);
    return { already: true, assigned: [], removed: [] };
  }

  const failed = checkRequirements(member, config.requirements);
  if (failed) throw new Error(failed);

  // Il database viene aggiornato prima dei ruoli: il controllo anti-bypass
  // usa lo stato del profilo e non rimuove l'assegnazione legittima.
  await db.member.update({
    where: { id: memberId },
    data: { verificationStatus: "VERIFIED", verifiedAt: new Date(), unverifiedAt: null },
  });

  const removed: string[] = [];
  const assigned: string[] = [];

  if (config.removeUnverifiedOnVerify) {
    if (await revoke(client, member, config.unverifiedRoleId, "Verifica completata", "rimozione UNVERIFIED")) {
      removed.push(config.unverifiedRoleId!);
      await writeLog(client, {
        type: "USER",
        module: "verification",
        action: "Ruolo UNVERIFIED rimosso",
        description: `UNVERIFIED rimosso a ${member.user.tag} dopo la verifica.`,
        targetId: member.id,
        targetTag: member.user.tag,
      });
    }
  }

  if (await grant(client, member, config.verifiedRoleId, "Verifica completata", "VERIFIED")) {
    assigned.push(config.verifiedRoleId);
    await writeLog(client, {
      type: "USER",
      module: "verification",
      action: "Ruolo VERIFIED assegnato",
      description: `${member.user.tag} è ora verificato, da ${actorTag}.`,
      targetId: member.id,
      targetTag: member.user.tag,
    });
  }

  if (await grant(client, member, config.awaitingWhitelistRoleId, "Attesa whitelist", "ATTESA WHITELIST")) {
    assigned.push(config.awaitingWhitelistRoleId!);
    await writeLog(client, {
      type: "USER",
      module: "verification",
      action: "Ruolo ATTESA WHITELIST assegnato",
      description: `${member.user.tag} è in attesa di whitelist.`,
      targetId: member.id,
      targetTag: member.user.tag,
    });
  }

  await writeLog(client, {
    type: "USER",
    module: "verification",
    action: "Verifica completata",
    description: `${member.user.tag} ha completato la verifica (data e ora registrate).`,
    actorTag,
    targetId: member.id,
    targetTag: member.user.tag,
    meta: { memberId, assigned, removed },
  });
  await saveRoleSnapshot(member);
  await runAutomations(client, "MEMBER_VERIFIED", { discordId: member.id, memberId, values: { memberId } });

  return { already: false, assigned, removed };
}

export async function handleVerifyButton(interaction: ButtonInteraction): Promise<void> {
  const member = interaction.guild
    ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
    : null;
  if (!member) {
    await interaction.reply({ content: errorText("Verifica disponibile solo nel server."), ephemeral: true });
    return;
  }
  try {
    const result = await verifyMember(interaction.client, member, interaction.user.tag);
    await interaction.reply({
      content: result.already
        ? "Sei già verificato."
        : "Verifica completata: hai ricevuto VERIFIED e ATTESA WHITELIST. Ora puoi richiedere la whitelist.",
      ephemeral: true,
    });
  } catch (error) {
    await interaction.reply({
      content: errorText(`Verifica non riuscita: ${error instanceof Error ? error.message : String(error)}`),
      ephemeral: true,
    });
  }
}

/** Approvazione whitelist: rimuove ATTESA WHITELIST e assegna il ruolo configurato. */
export async function applyWhitelistApproved(client: Client, memberId: string, applicationId?: string): Promise<string> {
  const profile = await db.member.findUnique({ where: { id: memberId } });
  if (!profile?.discordId) throw new Error("Profilo senza Discord ID.");
  if (profile.whitelistStatus !== "APPROVED" || (applicationId && !await db.whitelistApplication.findFirst({
    where: { id: applicationId, memberId, status: "APPROVED" }, select: { id: true },
  }))) return "Esito whitelist superato: nessun ruolo modificato.";
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const member = await guild.members.fetch(profile.discordId).catch(() => null);
  if (!member) throw new Error("Utente non presente nel server");

  const config = await getVerificationConfig();
  if (!config.whitelistRoleId) throw new Error("Ruolo cittadino whitelist non configurato.");

  const removed = await revoke(client, member, config.awaitingWhitelistRoleId, "Whitelist approvata", "rimozione ATTESA WHITELIST");
  if (removed) {
    await writeLog(client, {
      type: "USER",
      module: "verification",
      action: "Ruolo ATTESA WHITELIST rimosso",
      description: `ATTESA WHITELIST rimosso a ${member.user.tag} dopo l'approvazione.`,
      targetId: member.id,
      targetTag: member.user.tag,
    });
  }
  if (await grant(client, member, config.whitelistRoleId, "Whitelist approvata", "ruolo whitelist")) {
    await writeLog(client, {
      type: "USER",
      module: "whitelist",
      action: "Ruolo whitelist assegnato",
      description: `${member.user.tag} ha ricevuto il ruolo whitelist configurato.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId: config.whitelistRoleId },
    });
  }
  await grant(client, member, config.verifiedRoleId, "Whitelist approvata", "VERIFIED");
  for (const roleId of [WHITELIST_REJECTED_ROLE_ID, WHITELIST_POSTPONED_ROLE_ID]) {
    await revoke(client, member, roleId, "Whitelist approvata", "rimozione ruolo esito precedente");
  }
  const updatedMember = await guild.members.fetch({ user: member.id, force: true });
  if (!updatedMember.roles.cache.has(config.whitelistRoleId)) throw new Error("Ruolo cittadino non assegnato: verifica la gerarchia.");
  await saveRoleSnapshot(updatedMember);
  await runAutomations(client, "WHITELIST_APPROVED", {
    discordId: member.id,
    memberId,
    values: { memberId },
  });
  await notifyHub(client, {
    eventKey: `whitelist.approved:${applicationId ?? memberId}`, discordId: member.id,
    title: "WHITELIST APPROVATA",
    body: "La tua whitelist per Riverside RP è stata approvata. Il ruolo cittadino è stato assegnato.",
  });
  return `Whitelist approvata per ${member.user.tag}`;
}

export async function syncWhitelistStageRoles(client: Client, discordId: string, outcome: "PENDING" | "REJECTED" | "POSTPONED") {
  const profile = await db.member.findUnique({ where: { discordId }, select: { whitelistStatus: true } });
  if (profile?.whitelistStatus !== outcome) return false;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("Server Discord non configurato.");
  const guild = await client.guilds.fetch(guildId);
  const member = await guild.members.fetch({ user: discordId, force: true }).catch(() => null);
  if (!member) return true;
  const config = await getVerificationConfig();
  const roles = [config.awaitingWhitelistRoleId, WHITELIST_REJECTED_ROLE_ID, WHITELIST_POSTPONED_ROLE_ID];
  const expected = outcome === "PENDING" ? roles[0] : outcome === "REJECTED" ? roles[1] : roles[2];
  if (!expected) throw new Error("Ruolo esito whitelist non configurato.");
  if (!member.roles.cache.has(expected)) await member.roles.add(expected, `Esito whitelist ${outcome}`);
  for (const roleId of roles) {
    if (roleId && roleId !== expected && member.roles.cache.has(roleId)) await member.roles.remove(roleId, `Esito whitelist ${outcome}`);
  }
  await saveRoleSnapshot(await guild.members.fetch({ user: discordId, force: true }));
  return true;
}

/** Notifica privata delle decisioni whitelist diverse dall'approvazione. */
export async function notifyWhitelistDecision(
  client: Client,
  input: { discordId: string; outcome: string; applicationId?: string; reason?: string | null; topics?: string | null; retryAt?: string | null; detail?: string | null },
): Promise<string> {
  if (input.outcome === "POSTPONED" || input.outcome === "REJECTED") {
    if (input.applicationId && !await db.whitelistApplication.findFirst({
      where: { id: input.applicationId, member: { discordId: input.discordId }, status: input.outcome },
      select: { id: true },
    })) return "Esito whitelist superato.";
    if (!await syncWhitelistStageRoles(client, input.discordId, input.outcome)) return "Esito whitelist superato.";
  }
  const postponed = input.outcome === "POSTPONED";
  const lines = [
    postponed
      ? "La tua whitelist è stata rimandata. Puoi ripresentare la richiesta dopo il periodo di attesa."
      : input.outcome === "REJECTED"
        ? "La tua whitelist è stata negata."
        : "La tua richiesta whitelist è stata aggiornata.",
  ];
  if (input.reason) lines.push(`\nMotivazione: ${input.reason}`);
  if (input.detail) lines.push(`Dettaglio: ${input.detail}`);
  if (input.topics) lines.push(`Argomenti da ripassare: ${input.topics}`);
  if (input.retryAt) {
    const date = new Date(input.retryAt);
    if (!Number.isNaN(date.getTime())) lines.push(`Prossimo tentativo: ${date.toLocaleString("it-IT")}`);
  }
  await notifyHub(client, {
    eventKey: `whitelist.${input.outcome}:${input.applicationId ?? input.discordId}:${input.retryAt ?? ""}`,
    discordId: input.discordId, title: postponed ? "WHITELIST RIMANDATA" : "ESITO WHITELIST", body: lines.join("\n"),
  });
  return "Esito whitelist registrato nel centro notifiche.";
}

/** Anti-bypass: VERIFIED e ruolo whitelist non possono essere assegnati a mano. */
export async function guardVerificationRoles(
  client: Client,
  member: GuildMember,
  added: string[],
  trusted = false,
): Promise<void> {
  const profile = await db.member.findUnique({ where: { discordId: member.id } });
  const config = await getVerificationConfig();

  // Assegnazione manuale eseguita da Staff/Admin: è legittima, il bot non la annulla.
  // Lo stato viene allineato nel database così il pannello resta coerente.
  if (trusted) {
    const hasVerified = Boolean(config.verifiedRoleId && added.includes(config.verifiedRoleId));
    const hasWhitelist = Boolean(config.whitelistRoleId && added.includes(config.whitelistRoleId));
    if (hasVerified) {
      await db.member
        .updateMany({
          where: { discordId: member.id },
          data: { verificationStatus: "VERIFIED", verifiedAt: new Date(), unverifiedAt: null },
        })
        .catch(() => null);
    }
    if (hasWhitelist) {
      await db.member
        .updateMany({ where: { discordId: member.id }, data: { whitelistStatus: "APPROVED" } })
        .catch(() => null);
    }
    if (hasVerified || hasWhitelist) {
      await writeLog(client, {
        type: "STAFF",
        module: "verification",
        action: "Ruoli assegnati manualmente dallo staff",
        description: `Assegnazione manuale a ${member.user.tag} consentita: ruolo Staff/Admin riconosciuto. Ruoli: ${added
          .map((roleId) => `<@&${roleId}>`)
          .join(", ")}.`,
        targetId: member.id,
        targetTag: member.user.tag,
        meta: { added, hasVerified, hasWhitelist },
      });
    }
    await saveRoleSnapshot(member);
    return;
  }

  if (profile && config.verifiedRoleId && added.includes(config.verifiedRoleId) && !profile.verifiedAt) {
    await member.roles.remove(config.verifiedRoleId, "Verifica non completata").catch(() => null);
    await writeLog(client, {
      type: "SYSTEM",
      module: "verification",
      action: "Verifica aggirata bloccata",
      description: `Assegnazione manuale di VERIFIED a ${member.user.tag} annullata: verifica non registrata.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId: config.verifiedRoleId },
    });
  }

  if (profile && config.whitelistRoleId && added.includes(config.whitelistRoleId) && profile.whitelistStatus !== "APPROVED") {
    await member.roles.remove(config.whitelistRoleId, "Whitelist non approvata").catch(() => null);
    await writeLog(client, {
      type: "SYSTEM",
      module: "verification",
      action: "Ruolo whitelist manuale bloccato",
      description: `Assegnazione manuale del ruolo whitelist a ${member.user.tag} annullata: whitelist non approvata.`,
      targetId: member.id,
      targetTag: member.user.tag,
      meta: { roleId: config.whitelistRoleId },
    });
  }

  await saveRoleSnapshot(member);
}

/** Pubblica il messaggio di verifica con embed e pulsante nel canale indicato. */
export async function postVerificationPanel(client: Client, channelId: string): Promise<string> {
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato");
  const guild = client.guilds.cache.get(guildId) ?? (await client.guilds.fetch(guildId));
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    throw new Error(`Canale ${channelId} non valido o non testuale`);
  }

  const me = guild.members.me ?? (await guild.members.fetch(client.user?.id ?? ""));
  const permissions = (channel as TextChannel).permissionsFor(me);
  const required: [bigint, string][] = [
    [PermissionFlagsBits.ViewChannel, "Visualizzare il canale"],
    [PermissionFlagsBits.SendMessages, "Inviare messaggi"],
    [PermissionFlagsBits.EmbedLinks, "Inserire embed"],
    [PermissionFlagsBits.ReadMessageHistory, "Leggere la cronologia"],
  ];
  const missing = required.filter(([flag]) => !permissions?.has(flag)).map(([, label]) => label);
  if (missing.length > 0) {
    throw new Error(`Permessi mancanti nel canale #${(channel as TextChannel).name}: ${missing.join(", ")}`);
  }

  const config = await getVerificationConfig();
  const welcome = await getWelcomeConfig();
  const roleTag = (roleId: string | null): string => (roleId ? `<@&${roleId}>` : "non configurato");

  const container = panel({
    title: "Verifica il tuo account",
    description: [
      "Benvenuto in **Riverside RP**. Prima di accedere alla community devi verificare il tuo account Discord.",
      "",
      "**1.** Premi **Verificati** qui sotto.",
      `**2.** Il bot ti assegna ${roleTag(config.verifiedRoleId)} e ${roleTag(config.awaitingWhitelistRoleId)}.`,
      "**3.** Richiedi la whitelist dal portale [riversiderp.com/whitelist](https://riversiderp.com/whitelist).",
    ].join("\n"),
    imageUrl: "attachment://verifica-account.png",
    imageFirst: true,
    accentColor: null,
  });

  const buttons: ButtonBuilder[] = [
    new ButtonBuilder()
      .setCustomId("welcome:verify")
      .setLabel(welcome.verifyButtonLabel || "Verificati")
      .setEmoji("✅")
      .setStyle(ButtonStyle.Primary),
  ];
  if (welcome.rulesChannelId) {
    buttons.push(
      new ButtonBuilder()
        .setLabel("Regolamento")
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/channels/${guild.id}/${welcome.rulesChannelId}`),
    );
  }
  if (welcome.portalUrl && !/localhost|127\.0\.0\.1/i.test(welcome.portalUrl)) {
    buttons.push(new ButtonBuilder().setLabel(welcome.portalLabel || "Portale").setStyle(ButtonStyle.Link).setURL(welcome.portalUrl));
  }
  buttons.push(
    new ButtonBuilder()
      .setLabel("Portale whitelist")
      .setEmoji("📝")
      .setStyle(ButtonStyle.Link)
      .setURL("https://riversiderp.com/whitelist"),
  );

  container.addActionRowComponents(buttonRow(...buttons.slice(0, 5)));
  appendFooter(container, welcome.footer || brandName());

  // Riusa il pannello esistente (edit sul posto) ed elimina eventuali duplicati.
  let target: Message | null = null;
  const history = await (channel as TextChannel).messages.fetch({ limit: 50 }).catch(() => null);
  if (history) {
    for (const message of history.values()) {
      if (message.author.id !== client.user?.id) continue;
      if (!hasComponentCustomId(message.components, "welcome:verify")) continue;
      if (!target) {
        target = message;
        continue;
      }
      await message.delete().catch(() => null);
    }
  }

  const banner = path.join(process.cwd(), "public", "panels", "verifica-account.png");
  const payload = {
    ...v2Message(container),
    files: [new AttachmentBuilder(banner, { name: "verifica-account.png" })],
  };

  // Un messaggio legacy (embed) non può essere convertito in Components V2 via edit:
  // in quel caso viene rimosso e ricreato. I pannelli già V2 vengono aggiornati sul posto.
  let reuse = target && target.flags.has(MessageFlags.IsComponentsV2) ? target : null;
  if (target && !reuse) {
    await target.delete().catch(() => null);
  }

  const sent = await withRetry(
    () => (reuse ? reuse.edit(payload) : (channel as TextChannel).send(payload)),
    { label: "messaggio verifica", attempts: 3 },
  );

  await writeLog(client, {
    type: "SYSTEM",
    module: "verification",
    action: "Messaggio di verifica pubblicato",
    description: `Pannello di verifica inviato in #${(channel as TextChannel).name} (${channel.id}).`,
    meta: { channelId, messageId: sent.id },
  });

  return `Messaggio di verifica pubblicato in #${(channel as TextChannel).name} (ID ${sent.id})`;
}
