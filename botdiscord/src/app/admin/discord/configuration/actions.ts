"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";
import { splitIds } from "@/lib/forms";

function refresh(): void {
  revalidatePath("/admin/discord/configuration");
  revalidatePath("/admin/discord");
}

function colorValue(formData: FormData, key: string, fallback: string): string {
  const value = fdText(formData, key);
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export async function saveCounterAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const before = await db.memberCounterConfig.findUnique({ where: { id: "main" } });

  const data = {
    enabled: fdBool(formData, "enabled"),
    channelId: fdOptional(formData, "channelId"),
    format: fdText(formData, "format") || "ᴍᴇᴍʙʀɪ - {count}",
    intervalSeconds: clamp(fdNumber(formData, "intervalSeconds", 600), 300, 86400),
  };

  await db.memberCounterConfig.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: { ...data, lastError: null },
  });
  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Contatore membri aggiornato",
    description: `Canale ${data.channelId ?? "non impostato"}, formato "${data.format}", intervallo ${data.intervalSeconds}s.`,
    actor,
    meta: {
      before: { enabled: before?.enabled, channelId: before?.channelId, format: before?.format, interval: before?.intervalSeconds },
      after: data,
    },
  });
  await enqueueBotCommand("SYNC_CONFIG", {}, actor);
  refresh();
}

export async function updateCounterNowAction(): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  await enqueueBotCommand("UPDATE_COUNTER", {}, actor);
  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Aggiornamento contatore richiesto",
    description: "Aggiornamento immediato del contatore membri accodato per il bot.",
    actor,
  });
  revalidatePath("/admin/discord/configuration");
}

export async function syncAssetsAction(): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  await enqueueBotCommand("SYNC_DISCORD_ASSETS", {}, actor);
  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Sincronizzazione ruoli e canali richiesta",
    description: "Richiesta al bot di rileggere ruoli e canali reali del server.",
    actor,
  });
  revalidatePath("/admin/discord/configuration");
}

export async function saveWelcomeCardAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const before = await db.welcomeCardConfig.findUnique({ where: { id: "main" } });

  let backgroundUrl = fdOptional(formData, "backgroundUrl") ?? before?.backgroundUrl ?? null;
  const upload = formData.get("backgroundFile");
  if (upload instanceof File && upload.size > 0) {
    const allowed: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
    const extension = allowed[upload.type];
    if (!extension) throw new Error("Formato immagine non supportato (PNG, JPG o WEBP).");
    if (upload.size > 5 * 1024 * 1024) throw new Error("Immagine troppo grande: massimo 5 MB.");
    const directory = path.join(process.cwd(), "public", "welcome");
    await mkdir(directory, { recursive: true });
    const fileName = `background-${randomUUID()}.${extension}`;
    await writeFile(path.join(directory, fileName), Buffer.from(await upload.arrayBuffer()));
    backgroundUrl = `/welcome/${fileName}`;
  }

  const data = {
    enabled: fdBool(formData, "enabled"),
    backgroundUrl,
    logoUrl: fdOptional(formData, "logoUrl"),
    accentColor: colorValue(formData, "accentColor", "#4d7cf0"),
    textColor: colorValue(formData, "textColor", "#e8eaed"),
    overlayOpacity: clamp(fdNumber(formData, "overlayOpacity", 55), 0, 90),
    width: clamp(fdNumber(formData, "width", 1000), 600, 1600),
    height: clamp(fdNumber(formData, "height", 400), 300, 800),
    textX: clamp(fdNumber(formData, "textX", 280), 0, 1200),
    avatarX: clamp(fdNumber(formData, "avatarX", 64), 0, 1400),
    avatarY: clamp(fdNumber(formData, "avatarY", 112), 0, 700),
    avatarSize: clamp(fdNumber(formData, "avatarSize", 176), 48, 320),
    titleY: clamp(fdNumber(formData, "titleY", 112), 0, 800),
    nameY: clamp(fdNumber(formData, "nameY", 168), 0, 800),
    subtitleY: clamp(fdNumber(formData, "subtitleY", 232), 0, 800),
    footerY: clamp(fdNumber(formData, "footerY", 286), 0, 800),
    titleFontSize: clamp(fdNumber(formData, "titleFontSize", 24), 10, 60),
    nameFontSize: clamp(fdNumber(formData, "nameFontSize", 46), 16, 96),
    subtitleFontSize: clamp(fdNumber(formData, "subtitleFontSize", 22), 10, 60),
    footerFontSize: clamp(fdNumber(formData, "footerFontSize", 18), 10, 40),
    title: fdText(formData, "title") || "RIVERSIDE RP",
    subtitle: fdText(formData, "subtitle") || "BENVENUTO IN RIVERSIDE RP",
    footer: fdText(formData, "footer"),
    showMemberCount: fdBool(formData, "showMemberCount"),
    memberCountLabel: fdText(formData, "memberCountLabel") || "MEMBRO N° {count}",
  };

  await db.welcomeCardConfig.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });

  // Canali e messaggio di uscita restano nella stessa schermata di configurazione.
  const welcomeChannelId = fdOptional(formData, "welcomeChannelId");
  const leaveChannelId = fdOptional(formData, "leaveChannelId");
  const leaveMessage = fdText(formData, "leaveMessage");
  const welcomeBefore = await db.welcomeConfig.findUnique({ where: { id: "main" } });
  if (welcomeChannelId || welcomeBefore?.channelId) {
    await db.welcomeConfig.upsert({
      where: { id: "main" },
      create: { id: "main", channelId: welcomeChannelId, leaveChannelId, leaveMessage: leaveMessage || "Ha lasciato il server." },
      update: {
        ...(welcomeChannelId ? { channelId: welcomeChannelId } : {}),
        leaveChannelId,
        ...(leaveMessage ? { leaveMessage } : {}),
      },
    });
  }

  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Card di benvenuto aggiornata",
    description: `Sfondo ${data.backgroundUrl ?? "default"}, ${data.width}×${data.height}, colore ${data.accentColor}, canale ${welcomeChannelId ?? "invariato"}.`,
    actor,
    meta: {
      before: before
        ? { backgroundUrl: before.backgroundUrl, accentColor: before.accentColor, width: before.width, height: before.height, enabled: before.enabled }
        : null,
      after: { backgroundUrl: data.backgroundUrl, accentColor: data.accentColor, width: data.width, height: data.height, enabled: data.enabled },
    },
  });
  refresh();
}

export async function saveHierarchyAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const id = fdText(formData, "id");
  const name = fdText(formData, "name");
  const section = fdText(formData, "section");
  if (!name) throw new Error("Il nome dell'incarico è obbligatorio.");
  if (!section) throw new Error("La sezione è obbligatoria.");

  const data = {
    name,
    section,
    assigneeName: fdOptional(formData, "assigneeName"),
    discordRoleId: fdOptional(formData, "discordRoleId"),
    level: fdNumber(formData, "level", 0),
    priority: fdNumber(formData, "priority", 0),
    parentName: fdOptional(formData, "parentName"),
    notes: fdOptional(formData, "notes"),
  };

  if (id) {
    const before = await db.hierarchyEntry.findUnique({ where: { id } });
    if (!before) throw new Error("Voce di gerarchia non trovata.");
    await db.hierarchyEntry.update({ where: { id }, data });
    await panelLog({
      type: "STAFF",
      module: "hierarchy",
      action: "Gerarchia modificata",
      description: `"${before.name}": ruolo ${before.discordRoleId ?? "non associato"} → ${data.discordRoleId ?? "non associato"}, livello ${data.level}, priorità ${data.priority}.`,
      actor,
      targetId: before.discordRoleId,
      targetTag: name,
      meta: { before, after: data },
    });
  } else {
    const maxPosition = await db.hierarchyEntry.aggregate({ _max: { position: true } });
    const created = await db.hierarchyEntry.create({
      data: { ...data, position: (maxPosition._max.position ?? 0) + 1 },
    });
    await panelLog({
      type: "STAFF",
      module: "hierarchy",
      action: "Incarico aggiunto",
      description: `Aggiunto "${name}" (${section}), livello ${data.level}.`,
      actor,
      targetTag: name,
      meta: { created },
    });
  }
  refresh();
}

export async function deleteHierarchyAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const id = fdText(formData, "id");
  const entry = await db.hierarchyEntry.findUnique({ where: { id } });
  if (!entry) throw new Error("Voce di gerarchia non trovata.");
  await db.hierarchyEntry.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "hierarchy",
    action: "Incarico rimosso",
    description: `Rimosso "${entry.name}" (${entry.section}).`,
    actor,
    targetTag: entry.name,
    meta: { removed: entry },
  });
  refresh();
}

export async function savePermissionAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const categoryId = fdText(formData, "categoryId");
  const discordRoleId = fdText(formData, "discordRoleId");
  if (!/^\d{15,25}$/.test(discordRoleId)) throw new Error("ID ruolo Discord non valido.");
  const category = await db.ticketCategory.findUnique({ where: { id: categoryId } });
  if (!category) throw new Error("Categoria non trovata.");

  const data = {
    label: fdOptional(formData, "label"),
    canView: fdBool(formData, "canView"),
    canOpen: fdBool(formData, "canOpen"),
    canViewOthers: fdBool(formData, "canViewOthers"),
    canReply: fdBool(formData, "canReply"),
    canClaim: fdBool(formData, "canClaim"),
    canClose: fdBool(formData, "canClose"),
    canReopen: fdBool(formData, "canReopen"),
    canTranscribe: fdBool(formData, "canTranscribe"),
    canAddParticipants: fdBool(formData, "canAddParticipants"),
    canChangePriority: fdBool(formData, "canChangePriority"),
    canArchive: fdBool(formData, "canArchive"),
  };

  const before = await db.ticketPermission.findUnique({
    where: { categoryId_discordRoleId: { categoryId, discordRoleId } },
  });
  await db.ticketPermission.upsert({
    where: { categoryId_discordRoleId: { categoryId, discordRoleId } },
    create: { categoryId, discordRoleId, ...data },
    update: data,
  });
  await panelLog({
    type: "STAFF",
    module: "permissions",
    action: before ? "Permessi categoria aggiornati" : "Permessi categoria aggiunti",
    description: `Categoria "${category.label}", ruolo ${discordRoleId}: ${Object.entries(data)
      .filter(([key, value]) => key.startsWith("can") && value)
      .map(([key]) => key.replace("can", ""))
      .join(", ") || "nessun permesso"}.`,
    actor,
    targetId: discordRoleId,
    meta: { before, after: data, categoryId },
  });
  refresh();
}

export async function deletePermissionAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const id = fdText(formData, "id");
  const permission = await db.ticketPermission.findUnique({ where: { id }, include: { category: true } });
  if (!permission) throw new Error("Permesso non trovato.");
  await db.ticketPermission.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "permissions",
    action: "Permessi categoria rimossi",
    description: `Rimosso il ruolo ${permission.discordRoleId} dalla categoria "${permission.category.label}".`,
    actor,
    targetId: permission.discordRoleId,
    meta: { removed: permission },
  });
  refresh();
}

export async function saveCategoryDestinationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const id = fdText(formData, "id");
  const category = await db.ticketCategory.findUnique({ where: { id } });
  if (!category) throw new Error("Categoria non trovata.");
  const parentChannelId = fdOptional(formData, "parentChannelId");
  if (parentChannelId && !/^\d{15,25}$/.test(parentChannelId)) throw new Error("ID categoria Discord non valido.");
  const suggestedRoleNames = splitIds(fdText(formData, "suggestedRoleNames").replace(/\n/g, ","));

  await db.ticketCategory.update({
    where: { id },
    data: { parentChannelId, suggestedRoleNames },
  });
  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Categoria ticket configurata",
    description: `"${category.label}": destinazione ${category.parentChannelId ?? "nessuna"} → ${parentChannelId ?? "nessuna"}.`,
    actor,
    targetId: parentChannelId,
    meta: { before: { parentChannelId: category.parentChannelId }, after: { parentChannelId, suggestedRoleNames } },
  });
  refresh();
}

function normalizeRoleName(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Crea i permessi iniziali delle categorie partendo dai ruoli suggeriti,
 * risolvendo i nomi sui ruoli reali sincronizzati dal bot.
 */
export async function saveLogCategoryAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const categoryId = fdText(formData, "logCategoryId");
  if (!/^\d{15,25}$/.test(categoryId)) throw new Error("ID categoria non valido.");

  const guild = await db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } });
  if (!guild) throw new Error("Server non sincronizzato: avvia il bot una volta.");

  const before = guild.logCategoryId;
  await db.discordGuild.update({ where: { id: guild.id }, data: { logCategoryId: categoryId } });

  await panelLog({
    type: "STAFF",
    module: "logging",
    action: "Categoria log aggiornata",
    description: `Categoria dei canali di log impostata su ${categoryId}.`,
    actor,
    meta: { before, after: categoryId },
  });
  refresh();
}

export async function ensureLogChannelsAction(): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  await enqueueBotCommand("ENSURE_LOG_CHANNELS", {}, actor);
  await panelLog({
    type: "SYSTEM",
    module: "logging",
    action: "Creazione canali di log richiesta",
    description: "Richiesta al bot di creare o verificare i canali di log nella categoria configurata.",
    actor,
  });
  refresh();
}

export async function generateTicketPermissionsAction(): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const [categories, hierarchy, roles] = await Promise.all([
    db.ticketCategory.findMany({ include: { permissions: true } }),
    db.hierarchyEntry.findMany(),
    db.discordRoleSnapshot.findMany(),
  ]);
  if (roles.length === 0) {
    throw new Error("Nessun ruolo sincronizzato: avvia il bot e premi Sincronizza ruoli e canali.");
  }

  const roleByName = new Map<string, string>();
  for (const role of roles) roleByName.set(normalizeRoleName(role.name), role.roleId);
  const hierarchyByName = new Map<string, string>();
  for (const entry of hierarchy) {
    if (entry.discordRoleId) hierarchyByName.set(normalizeRoleName(entry.name), entry.discordRoleId);
  }

  const resolve = (name: string): string | null => {
    const key = normalizeRoleName(name);
    if (!key) return null;
    if (hierarchyByName.has(key)) return hierarchyByName.get(key)!;
    if (roleByName.has(key)) return roleByName.get(key)!;
    for (const [candidate, roleId] of roleByName) {
      if (candidate.length > 4 && (candidate.includes(key) || key.includes(candidate))) return roleId;
    }
    return null;
  };

  let created = 0;
  const unmatched = new Set<string>();
  const linked: { category: string; roleId: string; name: string }[] = [];

  for (const category of categories) {
    for (const name of category.suggestedRoleNames) {
      const roleId = resolve(name);
      if (!roleId) {
        unmatched.add(name);
        continue;
      }
      if (category.permissions.some((permission) => permission.discordRoleId === roleId)) continue;
      await db.ticketPermission.create({
        data: {
          categoryId: category.id,
          discordRoleId: roleId,
          label: name,
          canView: true,
          canOpen: true,
          canViewOthers: true,
          canReply: true,
          canClaim: true,
          canClose: true,
          canReopen: true,
          canTranscribe: true,
          canAddParticipants: true,
          canChangePriority: true,
          canArchive: true,
        },
      });
      created += 1;
      linked.push({ category: category.key, roleId, name });
    }
  }

  await panelLog({
    type: "STAFF",
    module: "permissions",
    action: "Permessi generati dai ruoli suggeriti",
    description: `${created} permessi creati su ${categories.length} categorie; ${unmatched.size} nomi non risolti.`,
    actor,
    meta: { created, unmatched: [...unmatched], linked },
  });
  refresh();
}

export async function saveChannelPurposeAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const channelId = fdText(formData, "channelId");
  const purpose = fdOptional(formData, "purpose");
  const channel = await db.discordChannelSnapshot.findUnique({ where: { channelId } });
  if (!channel) throw new Error("Canale non trovato nello snapshot: esegui la sincronizzazione.");
  await db.discordChannelSnapshot.update({ where: { channelId }, data: { purpose } });
  await panelLog({
    type: "STAFF",
    module: "configuration",
    action: "Funzione canale impostata",
    description: `#${channel.name}: ${channel.purpose ?? "nessuna"} → ${purpose ?? "nessuna"}.`,
    actor,
    targetId: channelId,
    meta: { before: { purpose: channel.purpose }, after: { purpose } },
  });
  refresh();
}
