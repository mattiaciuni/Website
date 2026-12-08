"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { fdBool, fdText } from "@/lib/formdata";
import { json } from "@/lib/json";

const TRIGGERS = [
  "MEMBER_JOIN",
  "MEMBER_VERIFIED",
  "ROLE_ASSIGNED",
  "ROLE_REMOVED",
  "WHITELIST_APPROVED",
  "APPLICATION_APPROVED",
  "TICKET_OPENED",
  "TICKET_CLOSED",
  "APPOINTMENT_CONFIRMED",
];

function refresh(): void {
  revalidatePath("/admin/automations");
  revalidatePath("/admin");
}

export async function saveAutomationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.automations.manage");
  const id = fdText(formData, "id");
  const name = fdText(formData, "name");
  const trigger = fdText(formData, "trigger");
  if (!name) throw new Error("Il nome è obbligatorio.");
  if (!TRIGGERS.includes(trigger)) throw new Error("Trigger non valido.");

  let conditions: unknown = {};
  try {
    conditions = JSON.parse(fdText(formData, "conditions") || "{}");
  } catch {
    throw new Error("Condizioni non valide: usa un oggetto JSON.");
  }

  let actions: unknown;
  try {
    actions = JSON.parse(fdText(formData, "actions") || "[]");
  } catch {
    throw new Error("Azioni non valide: usa un array JSON.");
  }
  if (!Array.isArray(actions) || actions.length === 0) throw new Error("Aggiungi almeno un'azione.");
  for (const action of actions) {
    if (typeof action !== "object" || action === null || typeof (action as { type?: unknown }).type !== "string") {
      throw new Error("Ogni azione deve avere una proprietà type.");
    }
  }

  const data = {
    name,
    trigger,
    conditions: json(conditions as Record<string, unknown>),
    actions: json(actions),
    enabled: fdBool(formData, "enabled"),
  };

  if (id) {
    const before = await db.automation.findUnique({ where: { id } });
    if (!before) throw new Error("Automazione non trovata.");
    await db.automation.update({ where: { id }, data });
    await panelLog({
      type: "STAFF",
      module: "automations",
      action: "Automazione modificata",
      description: `"${before.name}" aggiornata (${trigger}, ${actions.length} azioni).`,
      actor,
      meta: { automationId: id, before: { trigger: before.trigger, enabled: before.enabled }, after: { trigger, enabled: data.enabled } },
    });
  } else {
    const created = await db.automation.create({ data });
    await panelLog({
      type: "STAFF",
      module: "automations",
      action: "Automazione creata",
      description: `"${created.name}" su ${trigger} con ${actions.length} azioni.`,
      actor,
      meta: { automationId: created.id },
    });
  }
  refresh();
}

export async function toggleAutomationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.automations.manage");
  const id = fdText(formData, "id");
  const automation = await db.automation.findUnique({ where: { id } });
  if (!automation) throw new Error("Automazione non trovata.");
  await db.automation.update({ where: { id }, data: { enabled: !automation.enabled } });
  await panelLog({
    type: "STAFF",
    module: "automations",
    action: automation.enabled ? "Automazione disattivata" : "Automazione attivata",
    description: `"${automation.name}" ${automation.enabled ? "disattivata" : "attivata"}.`,
    actor,
    meta: { automationId: id },
  });
  refresh();
}

export async function deleteAutomationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.automations.manage");
  const id = fdText(formData, "id");
  const automation = await db.automation.findUnique({ where: { id } });
  if (!automation) return;
  await db.automation.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "automations",
    action: "Automazione eliminata",
    description: `"${automation.name}" eliminata.`,
    actor,
    meta: { automationId: id, before: { trigger: automation.trigger } },
  });
  refresh();
}
