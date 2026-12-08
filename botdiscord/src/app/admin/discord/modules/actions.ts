"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdText } from "@/lib/formdata";
import { MODULE_LABELS } from "@/lib/format";

export async function toggleModuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.modules");
  const key = fdText(formData, "key");
  if (!MODULE_LABELS[key]) throw new Error("Modulo sconosciuto.");

  const current = await db.moduleConfig.findUnique({ where: { key } });
  const enabled = !(current?.enabled ?? true);
  await db.moduleConfig.upsert({
    where: { key },
    create: { key, enabled },
    update: { enabled },
  });
  await panelLog({
    type: "STAFF",
    module: "modules",
    action: enabled ? "Modulo attivato" : "Modulo disattivato",
    description: `Modulo "${MODULE_LABELS[key].label}" ${enabled ? "attivato" : "disattivato"}.`,
    actor,
    meta: { key, enabled },
  });
  await enqueueBotCommand("SYNC_CONFIG", {}, actor);
  revalidatePath("/admin/discord/modules");
  revalidatePath("/admin/discord");
}

export async function saveLogChannelsAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.modules");
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("DISCORD_GUILD_ID non configurato: impostalo nel file .env del bot e del pannello.");

  const logChannelId = fdText(formData, "logChannelId") || null;
  const modLogChannelId = fdText(formData, "modLogChannelId") || null;

  await db.discordGuild.upsert({
    where: { discordId: guildId },
    create: { discordId: guildId, logChannelId, modLogChannelId },
    update: { logChannelId, modLogChannelId },
  });
  await panelLog({
    type: "STAFF",
    module: "logging",
    action: "Canali di log aggiornati",
    description: `Log: ${logChannelId ?? "non impostato"} · moderazione: ${modLogChannelId ?? "non impostato"}.`,
    actor,
    meta: { logChannelId, modLogChannelId },
  });
  await enqueueBotCommand("SYNC_CONFIG", {}, actor);
  revalidatePath("/admin/discord/modules");
}
