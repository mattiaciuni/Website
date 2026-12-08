"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { splitIds } from "@/lib/forms";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";

export async function saveWelcomeAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.welcome");
  const data = {
    enabled: fdBool(formData, "enabled"),
    channelId: fdOptional(formData, "channelId"),
    leaveChannelId: fdOptional(formData, "leaveChannelId"),
    title: fdText(formData, "title"),
    message: fdText(formData, "message"),
    footer: fdText(formData, "footer"),
    color: Math.min(Math.max(fdNumber(formData, "color", 5078256), 0), 16777215),
    showAvatar: fdBool(formData, "showAvatar"),
    showMemberCount: fdBool(formData, "showMemberCount"),
    initialRoleIds: splitIds(fdText(formData, "initialRoleIds")),
    verifiedRoleId: fdOptional(formData, "verifiedRoleId"),
    rulesChannelId: fdOptional(formData, "rulesChannelId"),
    portalUrl: fdOptional(formData, "portalUrl"),
    portalLabel: fdText(formData, "portalLabel") || "Accedi al portale",
    verifyButtonLabel: fdText(formData, "verifyButtonLabel") || "Verificati",
    verifyEnabled: fdBool(formData, "verifyEnabled"),
    leaveMessage: fdText(formData, "leaveMessage"),
    whitelistInfo: fdText(formData, "whitelistInfo"),
  };

  await db.welcomeConfig.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });
  await panelLog({
    type: "STAFF",
    module: "welcome",
    action: "Configurazione benvenuto aggiornata",
    description: `Canale benvenuto: ${data.channelId ?? "non impostato"}; ruoli iniziali: ${data.initialRoleIds.length}.`,
    actor,
    meta: { channelId: data.channelId, verifiedRoleId: data.verifiedRoleId },
  });
  revalidatePath("/admin/discord/welcome");
}
