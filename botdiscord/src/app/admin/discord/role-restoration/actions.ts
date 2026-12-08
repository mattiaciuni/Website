"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { fdBool, fdText } from "@/lib/formdata";
import { splitIds } from "@/lib/forms";

function refresh(): void {
  revalidatePath("/admin/discord/role-restoration");
}

export async function saveRoleRestorationSettingsAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles.restore");
  const restoreOnRejoin = fdBool(formData, "restoreOnRejoin");
  const restoreExcludedRoleIds = splitIds(fdText(formData, "excludedRoleIds"));
  await db.verificationConfig.upsert({
    where: { id: "main" },
    create: { id: "main", restoreOnRejoin, restoreExcludedRoleIds },
    update: { restoreOnRejoin, restoreExcludedRoleIds },
  });
  await panelLog({
    type: "STAFF",
    module: "role-restoration",
    action: "Impostazioni ripristino ruoli aggiornate",
    description: `Ripristino ${restoreOnRejoin ? "attivo" : "disattivato"}; ${restoreExcludedRoleIds.length} ruoli esclusi.`,
    actor,
    meta: { restoreOnRejoin, restoreExcludedRoleIds },
  });
  refresh();
}

export async function saveRoleRestoreRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles.restore");
  const roleId = fdText(formData, "roleId");
  const mode = fdText(formData, "mode");
  if (!roleId) throw new Error("Seleziona un ruolo.");
  if (!["ALWAYS", "NEVER", "VERIFIED", "APPROVAL"].includes(mode)) throw new Error("Modalità non valida.");
  const snapshot = await db.discordRoleSnapshot.findUnique({ where: { roleId } });
  const roleName = snapshot?.name ?? roleId;

  await db.roleRestoreRule.upsert({
    where: { roleId },
    create: { roleId, roleName, mode },
    update: { roleName, mode },
  });
  await panelLog({
    type: "STAFF",
    module: "role-restoration",
    action: "Regola ripristino ruolo salvata",
    description: `${roleName} (${roleId}): ${mode}.`,
    actor,
    meta: { roleId, mode },
  });
  refresh();
}

export async function deleteRoleRestoreRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles.restore");
  const id = fdText(formData, "id");
  const rule = await db.roleRestoreRule.findUnique({ where: { id } });
  if (!rule) return;
  await db.roleRestoreRule.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "role-restoration",
    action: "Regola ripristino ruolo rimossa",
    description: `${rule.roleName} (${rule.roleId}) torna alla modalità predefinita.`,
    actor,
    meta: { roleId: rule.roleId },
  });
  refresh();
}

export async function restoreRolesAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles.restore");
  const discordId = fdText(formData, "discordId");
  if (!discordId) throw new Error("Discord ID mancante.");
  await enqueueBotCommand("RESTORE_MEMBER_ROLES", { discordId }, actor);
  await panelLog({
    type: "STAFF",
    module: "role-restoration",
    action: "Ripristino ruoli richiesto manualmente",
    description: `Richiesto ripristino ruoli per ${discordId}.`,
    actor,
    targetId: discordId,
    meta: { discordId },
  });
  refresh();
}

export async function revokeRestoredRolesAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles.restore");
  const discordId = fdText(formData, "discordId");
  const roleIds = formData.getAll("roleIds").map((value) => String(value)).filter(Boolean);
  if (!discordId || roleIds.length === 0) throw new Error("Seleziona almeno un ruolo da revocare.");
  await enqueueBotCommand("REVOKE_MEMBER_ROLES", { discordId, roleIds }, actor);
  await panelLog({
    type: "STAFF",
    module: "role-restoration",
    action: "Annullamento ripristino ruoli",
    description: `Richiesta revoca di ${roleIds.length} ruoli per ${discordId}.`,
    actor,
    targetId: discordId,
    meta: { discordId, roleIds },
  });
  refresh();
}
