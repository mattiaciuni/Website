"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission, canGrant } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { assignRoleToMember, revokeRoleFromMember } from "@/server/assignments";
import { fdBool, fdOptional, fdText } from "@/lib/formdata";

function refresh(memberId?: string): void {
  revalidatePath("/admin/users");
  revalidatePath("/admin/whitelist");
  revalidatePath("/admin/roles");
  revalidatePath("/admin");
  if (memberId) revalidatePath(`/admin/users/${memberId}`);
}

export async function updateMemberAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.users.edit");
  const id = fdText(formData, "id");
  const member = await db.member.findUnique({ where: { id } });
  if (!member) throw new Error("Utente non trovato.");

  const birthDateRaw = fdOptional(formData, "birthDate");
  const declaredAgeRaw = fdOptional(formData, "declaredAge");
  const data = {
    icFirstName: fdOptional(formData, "icFirstName"),
    icLastName: fdOptional(formData, "icLastName"),
    steamHex: fdOptional(formData, "steamHex"),
    steamId: fdOptional(formData, "steamId"),
    notes: fdOptional(formData, "notes"),
    discordUsername: fdOptional(formData, "discordUsername") ?? member.discordUsername,
    ...(formData.has("birthDate") ? { birthDate: birthDateRaw ? new Date(birthDateRaw) : null } : {}),
    ...(formData.has("declaredAge")
      ? { declaredAge: declaredAgeRaw ? Math.min(Math.max(Number(declaredAgeRaw), 0), 120) : null }
      : {}),
    ...(formData.has("citizenStatus") ? { citizenStatus: fdText(formData, "citizenStatus") || "ACTIVE" } : {}),
  };

  await db.member.update({ where: { id }, data });
  await panelLog({
    type: "STAFF",
    module: "users",
    action: "Profilo utente aggiornato",
    description: `Profilo di ${member.discordUsername ?? member.id} aggiornato.`,
    actor,
    targetId: member.discordId ?? member.id,
    targetTag: member.discordUsername ?? member.id,
    meta: { before: { ic: [member.icFirstName, member.icLastName].filter(Boolean).join(" "), steamHex: member.steamHex }, after: { ic: [data.icFirstName, data.icLastName].filter(Boolean).join(" "), steamHex: data.steamHex } },
  });
  refresh(id);
}

export async function assignManagementRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const memberId = fdText(formData, "memberId");
  const roleId = fdText(formData, "roleId");
  if (!roleId) throw new Error("Seleziona un ruolo gestionale.");
  await assignRoleToMember({ memberId, roleId, actor });
  refresh(memberId);
}

export async function revokeManagementRoleAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.roles.manage");
  const memberId = fdText(formData, "memberId");
  const roleId = fdText(formData, "roleId");
  await revokeRoleFromMember({ memberId, roleId, actor });
  refresh(memberId);
}

export async function addOverrideAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.permissions.manage");
  const memberId = fdText(formData, "memberId");
  const permission = fdText(formData, "permission");
  const effect = fdText(formData, "effect") === "DENY" ? "DENY" : "ALLOW";
  if (!permission) throw new Error("Seleziona un permesso.");

  if (effect === "ALLOW" && !canGrant(actor, permission)) {
    throw new Error("Non puoi concedere un permesso che non possiedi.");
  }

  await db.permissionOverride.upsert({
    where: { memberId_permission: { memberId, permission } },
    create: { memberId, permission, effect, reason: fdOptional(formData, "reason"), createdById: actor.id },
    update: { effect, reason: fdOptional(formData, "reason"), createdById: actor.id },
  });

  await panelLog({
    type: "STAFF",
    module: "permissions",
    action: "Eccezione permesso salvata",
    description: `${effect === "ALLOW" ? "Concesso" : "Negato"} ${permission} a un utente.`,
    actor,
    meta: { memberId, permission, effect },
  });
  refresh(memberId);
}

export async function removeOverrideAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("admin.permissions.manage");
  const id = fdText(formData, "id");
  const memberId = fdText(formData, "memberId");
  const override = await db.permissionOverride.findUnique({ where: { id } });
  if (!override) return;
  await db.permissionOverride.delete({ where: { id } });
  await panelLog({
    type: "STAFF",
    module: "permissions",
    action: "Eccezione permesso rimossa",
    description: `Rimossa l'eccezione ${override.permission} (${override.effect}).`,
    actor,
    meta: { memberId, permission: override.permission },
  });
  refresh(memberId);
}

export async function createMemberAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.users.edit");
  const discordId = fdOptional(formData, "discordId");
  if (!discordId) throw new Error("Discord ID obbligatorio.");
  const member = await db.member.create({
    data: {
      discordId,
      discordUsername: fdOptional(formData, "discordUsername"),
      icFirstName: fdOptional(formData, "icFirstName"),
      icLastName: fdOptional(formData, "icLastName"),
      steamHex: fdOptional(formData, "steamHex"),
      steamId: fdOptional(formData, "steamId"),
    },
  });
  await panelLog({
    type: "STAFF",
    module: "users",
    action: "Profilo utente creato",
    description: `Creato profilo per Discord ${discordId}.`,
    actor,
    targetId: discordId,
    meta: { memberId: member.id },
  });
  refresh(member.id);
}

export async function setVerificationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.users.edit");
  const memberId = fdText(formData, "memberId");
  const verified = fdBool(formData, "verified");
  await db.member.update({
    where: { id: memberId },
    data: { verificationStatus: verified ? "VERIFIED" : "NONE" },
  });
  await panelLog({
    type: "STAFF",
    module: "users",
    action: verified ? "Utente verificato manualmente" : "Verifica rimossa",
    description: "Stato verifica aggiornato dal pannello.",
    actor,
    meta: { memberId },
  });
  refresh(memberId);
}
