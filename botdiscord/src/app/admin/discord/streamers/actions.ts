"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";

function refresh(): void {
  revalidatePath("/admin/discord/streamers");
  revalidatePath("/admin/discord");
}

export async function saveStreamConfigAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.streamers");
  const data = {
    enabled: fdBool(formData, "enabled"),
    channelId: fdOptional(formData, "channelId"),
    pollInterval: Math.max(fdNumber(formData, "pollInterval", 120), 30),
    titleTemplate: fdText(formData, "titleTemplate"),
    message: fdText(formData, "message"),
    showThumbnail: fdBool(formData, "showThumbnail"),
    mentionRoleId: fdOptional(formData, "mentionRoleId"),
  };
  await db.streamConfig.upsert({ where: { id: "main" }, create: { id: "main", ...data }, update: data });
  await panelLog({
    type: "STAFF",
    module: "streamers",
    action: "Configurazione notifiche live aggiornata",
    description: `Canale ${data.channelId ?? "non impostato"}, intervallo ${data.pollInterval}s.`,
    actor,
    meta: data,
  });
  await enqueueBotCommand("SYNC_CONFIG", {}, actor);
  refresh();
}

export async function addStreamerAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.streamers");
  const discordId = fdText(formData, "discordId");
  const displayName = fdText(formData, "displayName");
  if (!/^\d{15,25}$/.test(discordId)) throw new Error("ID Discord non valido.");
  if (!displayName) throw new Error("Il nome streamer è obbligatorio.");

  const existing = await db.streamer.findUnique({ where: { discordId } });
  if (existing) throw new Error("Streamer già registrato.");

  const twitchLogin = fdOptional(formData, "twitchLogin");
  const created = await db.streamer.create({
    data: {
      discordId,
      displayName,
      twitchLogin: twitchLogin ? twitchLogin.toLowerCase() : null,
      youtubeUrl: fdOptional(formData, "youtubeUrl"),
      tiktokUrl: fdOptional(formData, "tiktokUrl"),
      roleId: fdOptional(formData, "roleId"),
      notes: fdOptional(formData, "notes"),
      verified: false,
    },
  });
  await panelLog({
    type: "STAFF",
    module: "streamers",
    action: "Streamer registrato",
    description: `${displayName} aggiunto all'elenco streamer${twitchLogin ? ` (Twitch: ${twitchLogin})` : ""}.`,
    actor,
    targetId: discordId,
    targetTag: displayName,
    meta: { streamerId: created.id },
  });
  refresh();
}

export async function toggleStreamerAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.streamers");
  const id = fdText(formData, "id");
  const field = fdText(formData, "field");
  const streamer = await db.streamer.findUnique({ where: { id } });
  if (!streamer) throw new Error("Streamer non trovato.");

  if (field === "verified") {
    const verified = !streamer.verified;
    await db.streamer.update({
      where: { id },
      data: { verified, verifiedAt: verified ? new Date() : null, verifiedBy: verified ? actor.email : null },
    });
    await panelLog({
      type: "STAFF",
      module: "streamers",
      action: verified ? "Account streamer verificato" : "Verifica streamer revocata",
      description: `Verifica account di ${streamer.displayName} ${verified ? "confermata" : "revocata"}.`,
      actor,
      targetId: streamer.discordId,
      targetTag: streamer.displayName,
    });
  } else {
    await db.streamer.update({ where: { id }, data: { enabled: !streamer.enabled } });
    await panelLog({
      type: "STAFF",
      module: "streamers",
      action: streamer.enabled ? "Streamer disattivato" : "Streamer riattivato",
      description: `${streamer.displayName} ${streamer.enabled ? "disattivato" : "riattivato"}.`,
      actor,
      targetId: streamer.discordId,
      targetTag: streamer.displayName,
    });
  }
  refresh();
}

export async function deleteStreamerAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.streamers");
  const id = fdText(formData, "id");
  const streamer = await db.streamer.findUnique({ where: { id } });
  if (!streamer) throw new Error("Streamer non trovato.");
  await db.streamer.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "streamers",
    action: "Streamer rimosso",
    description: `${streamer.displayName} rimosso dall'elenco streamer.`,
    actor,
    targetId: streamer.discordId,
    targetTag: streamer.displayName,
  });
  refresh();
}

export async function checkStreamsAction(): Promise<void> {
  const actor = await assertPermission("discord.streamers");
  await enqueueBotCommand("STREAM_CHECK", {}, actor);
  await panelLog({
    type: "STAFF",
    module: "streamers",
    action: "Controllo live richiesto",
    description: "Controllo manuale delle dirette Twitch accodato per il bot.",
    actor,
  });
  refresh();
}
