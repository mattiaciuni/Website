"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { splitIds } from "@/lib/forms";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";

function refresh(): void {
  revalidatePath("/admin/discord/roles");
  revalidatePath("/admin/discord");
}

export async function saveRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles");
  const id = fdText(formData, "id");
  const roleId = fdText(formData, "roleId");
  const label = fdText(formData, "label");
  if (!/^\d{15,25}$/.test(roleId)) throw new Error("ID ruolo Discord non valido.");
  if (!label) throw new Error("Il nome della regola è obbligatorio.");

  const data = {
    label,
    roleId,
    prefix: fdText(formData, "prefix"),
    format: fdText(formData, "format") || "{prefix} {name}",
    priority: fdNumber(formData, "priority", 0),
    nameSource: fdText(formData, "nameSource") || "NICKNAME",
    exceptionsRoleIds: splitIds(fdText(formData, "exceptionsRoleIds")),
    restoreOnRemoval: fdBool(formData, "restoreOnRemoval"),
    maxLength: Math.min(Math.max(fdNumber(formData, "maxLength", 32), 2), 32),
    enabled: fdBool(formData, "enabled"),
  };

  try {
    if (id) {
      await db.nicknameRule.update({ where: { id }, data });
    } else {
      await db.nicknameRule.create({ data });
    }
  } catch {
    throw new Error("Esiste già una regola collegata a questo ruolo Discord.");
  }

  await panelLog({
    type: "STAFF",
    module: "nicknames",
    action: id ? "Regola nickname aggiornata" : "Regola nickname creata",
    description: `Regola "${label}" per il ruolo ${roleId}: prefisso "${data.prefix}", priorità ${data.priority}.`,
    actor,
    meta: data,
  });
  refresh();
}

export async function toggleRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles");
  const id = fdText(formData, "id");
  const rule = await db.nicknameRule.findUnique({ where: { id } });
  if (!rule) throw new Error("Regola non trovata.");
  await db.nicknameRule.update({ where: { id }, data: { enabled: !rule.enabled } });
  await panelLog({
    type: "STAFF",
    module: "nicknames",
    action: rule.enabled ? "Automazione nickname disattivata" : "Automazione nickname attivata",
    description: `Regola "${rule.label}" ${rule.enabled ? "disattivata" : "attivata"}.`,
    actor,
    meta: { ruleId: id },
  });
  refresh();
}

export async function deleteRuleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.roles");
  const id = fdText(formData, "id");
  const rule = await db.nicknameRule.findUnique({ where: { id } });
  if (!rule) throw new Error("Regola non trovata.");
  await db.nicknameRule.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "nicknames",
    action: "Regola nickname eliminata",
    description: `Eliminata la regola "${rule.label}".`,
    actor,
  });
  refresh();
}
