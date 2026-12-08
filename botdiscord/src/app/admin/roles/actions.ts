"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission, canGrant } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { assignRoleToMember, revokeRoleFromMember } from "@/server/assignments";
import { splitIds } from "@/lib/forms";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";

function refresh(id?: string): void {
  revalidatePath("/admin/roles");
  revalidatePath("/admin/users");
  revalidatePath("/admin");
  if (id) revalidatePath(`/admin/roles/${id}`);
}

export async function saveManagementRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const id = fdText(formData, "id");
  const name = fdText(formData, "name");
  const key = fdText(formData, "key").toLowerCase().replace(/[^a-z0-9_-]/g, "");
  if (!name) throw new Error("Il nome del ruolo è obbligatorio.");
  if (!key) throw new Error("La chiave del ruolo è obbligatoria (lettere, numeri, - e _).");

  const permissions = formData.getAll("sitePermissions").map((value) => String(value));
  for (const permission of permissions) {
    if (!canGrant(actor, permission)) {
      throw new Error(`Non puoi configurare il permesso ${permission}: non lo possiedi.`);
    }
  }

  const colorInput = fdText(formData, "color").replace("#", "");
  const color = /^[0-9a-fA-F]{6}$/.test(colorInput) ? parseInt(colorInput, 16) : 5078256;

  const data = {
    key,
    name,
    category: fdText(formData, "category") || "Staff",
    color,
    discordRoleId: fdOptional(formData, "discordRoleId"),
    hierarchyLevel: fdNumber(formData, "hierarchyLevel", 0),
    parentRoleId: fdOptional(formData, "parentRoleId"),
    sitePermissions: permissions,
    discordPermissions: splitIds(fdText(formData, "discordPermissions")),
    sections: splitIds(fdText(formData, "sections")),
    readOnly: fdBool(formData, "readOnly"),
    active: fdBool(formData, "active"),
  };

  if (data.parentRoleId === id) throw new Error("Un ruolo non può essere padre di sé stesso.");

  if (id) {
    const before = await db.managementRole.findUnique({ where: { id } });
    if (!before) throw new Error("Ruolo non trovato.");
    await db.managementRole.update({ where: { id }, data });
    await panelLog({
      type: "STAFF",
      module: "roles",
      action: "Ruolo gestionale modificato",
      description: `Ruolo "${before.name}" aggiornato (${permissions.length} permessi sito, ${data.discordRoleId ?? "nessun ruolo Discord"}).`,
      actor,
      meta: {
        roleId: id,
        before: { name: before.name, permissions: before.sitePermissions, discordRoleId: before.discordRoleId },
        after: { name: data.name, permissions, discordRoleId: data.discordRoleId },
      },
    });
    refresh(id);
  } else {
    const created = await db.managementRole.create({ data });
    await panelLog({
      type: "STAFF",
      module: "roles",
      action: "Ruolo gestionale creato",
      description: `Creato ruolo "${created.name}" con ${permissions.length} permessi sito.`,
      actor,
      meta: { roleId: created.id, after: { name: created.name, permissions } },
    });
    refresh(created.id);
  }
}

export async function deleteManagementRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const id = fdText(formData, "id");
  const role = await db.managementRole.findUnique({ where: { id }, include: { assignments: true } });
  if (!role) throw new Error("Ruolo non trovato.");
  if (role.system) throw new Error("I ruoli di sistema non possono essere eliminati.");
  if (role.discordRoleId) {
    const others = await db.managementRole.count({ where: { discordRoleId: role.discordRoleId, id: { not: role.id } } });
    if (others > 0) throw new Error("Ruolo Discord già collegato a un altro ruolo gestionale.");
  }

  await db.managementRole.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "roles",
    action: "Ruolo gestionale eliminato",
    description: `Ruolo "${role.name}" eliminato dal gestionale (ruolo Discord ${role.discordRoleId ?? "non collegato"} non modificato).`,
    actor,
    meta: { roleId: id, discordRoleId: role.discordRoleId, before: { name: role.name, permissions: role.sitePermissions } },
  });
  refresh();
}

export async function assignRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const memberId = fdText(formData, "memberId");
  const roleId = fdText(formData, "roleId");
  if (!roleId) throw new Error("Seleziona un ruolo.");
  await assignRoleToMember({ memberId, roleId, actor });
  refresh(roleId);
}

export async function revokeRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const memberId = fdText(formData, "memberId");
  const roleId = fdText(formData, "roleId");
  await revokeRoleFromMember({ memberId, roleId, actor });
  refresh(roleId);
}
