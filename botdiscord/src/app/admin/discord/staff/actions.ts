"use server";

import { revalidatePath } from "next/cache";
import type { PanelRole } from "@prisma/client";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { hashPassword } from "@/lib/password";
import { ROLE_LABELS } from "@/lib/permissions";
import { fdBool, fdOptional, fdText } from "@/lib/formdata";

function validRole(value: string): PanelRole {
  if (!(value in ROLE_LABELS)) throw new Error("Ruolo pannello non valido.");
  return value as PanelRole;
}

export async function createPanelUserAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.staff");
  const email = fdText(formData, "email").toLowerCase();
  const displayName = fdText(formData, "displayName");
  const password = fdText(formData, "password");
  const role = validRole(fdText(formData, "role"));

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Email non valida.");
  if (!displayName) throw new Error("Il nome è obbligatorio.");
  if (password.length < 10) throw new Error("La password deve contenere almeno 10 caratteri.");

  const existing = await db.panelUser.findUnique({ where: { email } });
  if (existing) throw new Error("Esiste già un account con questa email.");

  const created = await db.panelUser.create({
    data: {
      email,
      displayName,
      role,
      passwordHash: hashPassword(password),
      discordId: fdOptional(formData, "discordId"),
    },
  });
  await panelLog({
    type: "STAFF",
    module: "staff",
    action: "Account pannello creato",
    description: `Creato account ${email} con ruolo ${ROLE_LABELS[role]}.`,
    actor,
    targetId: created.id,
    targetTag: email,
    meta: { role },
  });
  revalidatePath("/admin/discord/staff");
}

export async function updatePanelUserAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.staff");
  const id = fdText(formData, "id");
  const user = await db.panelUser.findUnique({ where: { id } });
  if (!user) throw new Error("Utente non trovato.");

  const role = validRole(fdText(formData, "role"));
  const active = fdBool(formData, "active");
  const displayName = fdText(formData, "displayName") || user.displayName;

  if (id === actor.id && (!active || role !== user.role)) {
    throw new Error("Non puoi disattivare o cambiare il ruolo del tuo account.");
  }

  if (user.role === "FOUNDER" && role !== "FOUNDER") {
    const founders = await db.panelUser.count({ where: { role: "FOUNDER", active: true } });
    if (founders <= 1) throw new Error("Deve rimanere almeno un founder attivo.");
  }

  await db.panelUser.update({
    where: { id },
    data: { role, active, displayName, discordId: fdOptional(formData, "discordId") },
  });
  if (!active) await db.panelSession.deleteMany({ where: { userId: id } });

  await panelLog({
    type: "STAFF",
    module: "staff",
    action: "Permessi pannello modificati",
    description: `${user.email}: ruolo ${ROLE_LABELS[user.role]} → ${ROLE_LABELS[role]}, ${active ? "attivo" : "disattivato"}.`,
    actor,
    targetId: id,
    targetTag: user.email,
    meta: { from: user.role, to: role, active },
  });
  revalidatePath("/admin/discord/staff");
}

export async function resetPasswordAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.staff");
  const id = fdText(formData, "id");
  const password = fdText(formData, "password");
  if (password.length < 10) throw new Error("La password deve contenere almeno 10 caratteri.");
  const user = await db.panelUser.findUnique({ where: { id } });
  if (!user) throw new Error("Utente non trovato.");

  await db.panelUser.update({ where: { id }, data: { passwordHash: hashPassword(password) } });
  await db.panelSession.deleteMany({ where: { userId: id } });
  await panelLog({
    type: "STAFF",
    module: "staff",
    action: "Password reimpostata",
    description: `Password reimpostata per ${user.email}; sessioni attive terminate.`,
    actor,
    targetId: id,
    targetTag: user.email,
  });
  revalidatePath("/admin/discord/staff");
}
