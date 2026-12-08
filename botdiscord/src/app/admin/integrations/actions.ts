"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdText } from "@/lib/formdata";

function refresh(): void {
  revalidatePath("/admin/integrations");
  revalidatePath("/admin");
}

export async function syncAssetsAction(): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  await enqueueBotCommand("SYNC_DISCORD_ASSETS", {}, actor);
  await panelLog({ type: "SYSTEM", module: "integrations", action: "Sincronizzazione ruoli e canali richiesta", description: "Richiesta al bot di risincronizzare ruoli e canali.", actor });
  refresh();
}

export async function syncMembersAction(): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  await enqueueBotCommand("SYNC_MEMBERS", {}, actor);
  await panelLog({ type: "SYSTEM", module: "integrations", action: "Sincronizzazione utenti richiesta", description: "Richiesta al bot di sincronizzare gli utenti del server.", actor });
  refresh();
}

export async function syncConfigAction(): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  await enqueueBotCommand("SYNC_CONFIG", {}, actor);
  await panelLog({ type: "SYSTEM", module: "integrations", action: "Ricaricamento configurazione richiesto", description: "Il bot ricaricherà la configurazione dal database.", actor });
  refresh();
}

export async function checkDiscordAction(): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  const token = process.env.DISCORD_TOKEN;
  try {
    if (!token) throw new Error("DISCORD_TOKEN non configurato");
    const response = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Discord API HTTP ${response.status}`);
    const me = (await response.json()) as { username?: string; id?: string };
    await panelLog({
      type: "SYSTEM",
      module: "integrations",
      action: "Verifica connessione Discord",
      description: `Connessione API riuscita: bot ${me.username ?? me.id}.`,
      actor,
      meta: { botId: me.id, botName: me.username },
    });
  } catch (error) {
    await panelLog({
      type: "SYSTEM",
      module: "integrations",
      action: "Verifica connessione Discord fallita",
      description: error instanceof Error ? error.message : String(error),
      actor,
    });
    throw new Error(`Verifica fallita: ${error instanceof Error ? error.message : String(error)}`);
  }
  refresh();
}

export async function retryCommandAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  const id = fdText(formData, "id");
  const command = await db.botCommand.findUnique({ where: { id } });
  if (!command) return;
  await db.botCommand.update({ where: { id }, data: { status: "PENDING", error: null, result: null, processedAt: null } });
  await panelLog({ type: "SYSTEM", module: "integrations", action: "Operazione in coda riproposta", description: `Comando ${command.type} rimesso in coda.`, actor, meta: { commandId: id } });
  refresh();
}

export async function scanConflictsAction(): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  const [roles, snapshots, channels, categories, counter, welcome, access, logChannels, panelUsers, members] = await Promise.all([
    db.managementRole.findMany(),
    db.discordRoleSnapshot.findMany({ select: { roleId: true } }),
    db.discordChannelSnapshot.findMany({ select: { channelId: true } }),
    db.ticketCategory.findMany({ select: { id: true, label: true, parentChannelId: true } }),
    db.memberCounterConfig.findUnique({ where: { id: "main" } }),
    db.welcomeConfig.findUnique({ where: { id: "main" } }),
    db.accessFormConfig.findUnique({ where: { id: "main" } }),
    db.logChannelConfig.findMany(),
    db.panelUser.findMany({ where: { discordId: { not: null } }, select: { id: true, discordId: true, email: true } }),
    db.member.findMany({ select: { discordId: true, panelUserId: true } }),
  ]);

  const roleIds = new Set(snapshots.map((role) => role.roleId));
  const channelIds = new Set(channels.map((channel) => channel.channelId));
  const memberByDiscord = new Map(members.map((member) => [member.discordId, member]));
  const candidates: { entity: string; entityId: string; label: string; localValue: string; remoteValue: string }[] = [];

  for (const role of roles) {
    if (role.discordRoleId && !roleIds.has(role.discordRoleId)) {
      candidates.push({
        entity: "management_role",
        entityId: role.id,
        label: role.name,
        localValue: role.discordRoleId,
        remoteValue: "ruolo non presente nello snapshot Discord",
      });
    }
  }

  const channelChecks: { id: string | null | undefined; label: string }[] = [
    { id: counter?.channelId, label: "Contatore membri" },
    { id: welcome?.channelId, label: "Benvenuto" },
    { id: access?.channelId, label: "Accesso assistenza" },
    ...logChannels.map((entry) => ({ id: entry.channelId, label: `Log ${entry.type}` })),
    ...categories.map((category) => ({ id: category.parentChannelId, label: `Categoria ticket ${category.label}` })),
  ];
  for (const check of channelChecks) {
    if (check.id && !channelIds.has(check.id)) {
      candidates.push({
        entity: "channel",
        entityId: check.id,
        label: check.label,
        localValue: check.id,
        remoteValue: "canale non presente nello snapshot Discord",
      });
    }
  }

  for (const panelUser of panelUsers) {
    if (panelUser.discordId && !memberByDiscord.has(panelUser.discordId)) {
      candidates.push({
        entity: "panel_user",
        entityId: panelUser.id,
        label: panelUser.email,
        localValue: panelUser.discordId,
        remoteValue: "nessun profilo centrale collegato",
      });
    }
  }

  let created = 0;
  for (const candidate of candidates) {
    const existing = await db.syncConflict.findFirst({
      where: { entity: candidate.entity, entityId: candidate.entityId, status: "OPEN" },
    });
    if (existing) continue;
    await db.syncConflict.create({ data: candidate });
    created += 1;
  }

  await panelLog({
    type: "SYSTEM",
    module: "integrations",
    action: "Scansione conflitti",
    description: `${created} nuovi conflitti rilevati su ${candidates.length} anomalie.`,
    actor,
    meta: { created, total: candidates.length },
  });
  refresh();
}

export async function resolveConflictAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.integrations.manage");
  const id = fdText(formData, "id");
  const resolution = fdText(formData, "resolution");
  const note = fdText(formData, "note") || `Risolto: ${resolution}`;
  const conflict = await db.syncConflict.findUnique({ where: { id } });
  if (!conflict) return;
  await db.syncConflict.update({
    where: { id },
    data: { status: resolution === "IGNORE" ? "IGNORED" : "RESOLVED", note, resolvedAt: new Date(), resolvedByTag: `${actor.displayName} (${actor.email})` },
  });
  await panelLog({
    type: "SYSTEM",
    module: "integrations",
    action: "Conflitto risolto",
    description: `${conflict.label ?? conflict.entity}: ${resolution}. ${note}`,
    actor,
    meta: { conflictId: id, resolution, before: conflict.status, after: "RESOLVED" },
  });
  refresh();
}
