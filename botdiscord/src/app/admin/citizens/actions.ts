"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { fdOptional, fdText } from "@/lib/formdata";

function refresh(memberId?: string): void {
  revalidatePath("/admin/citizens");
  revalidatePath("/admin/citizens/attention");
  revalidatePath("/admin/users");
  if (memberId) revalidatePath(`/admin/users/${memberId}`);
}

export async function createAttentionAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.citizens.attention");
  const memberId = fdText(formData, "memberId");
  const reason = fdText(formData, "reason");
  if (!memberId || !reason) throw new Error("Seleziona il cittadino e inserisci la motivazione.");
  const member = await db.member.findUnique({ where: { id: memberId } });
  if (!member) throw new Error("Cittadino non trovato.");

  const category = fdText(formData, "category") || "NOTE";
  const status = fdText(formData, "status") || "ATTENTION";
  const record = await db.citizenAttention.create({
    data: {
      memberId,
      category,
      status,
      reason,
      notes: fdOptional(formData, "notes"),
      evidence: fdOptional(formData, "evidence"),
      createdByTag: `${actor.displayName} (${actor.email})`,
    },
  });

  await panelLog({
    type: "STAFF",
    module: "citizens",
    action: "Segnalazione cittadino creata",
    description: `${member.discordUsername ?? memberId}: ${status} · ${reason}`,
    actor,
    targetId: member.discordId ?? memberId,
    targetTag: member.discordUsername ?? memberId,
    meta: { attentionId: record.id, category, status, memberId },
  });
  refresh(memberId);
}

export async function resolveAttentionAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("site.citizens.attention");
  const id = fdText(formData, "id");
  const record = await db.citizenAttention.findUnique({ where: { id }, include: { member: true } });
  if (!record) throw new Error("Segnalazione non trovata.");

  await db.citizenAttention.update({
    where: { id },
    data: { resolvedAt: new Date(), resolvedByTag: `${actor.displayName} (${actor.email})` },
  });
  await panelLog({
    type: "STAFF",
    module: "citizens",
    action: "Segnalazione cittadino chiusa",
    description: `Chiusa la segnalazione ${record.status} di ${record.member.discordUsername ?? record.memberId}.`,
    actor,
    targetId: record.member.discordId ?? record.memberId,
    targetTag: record.member.discordUsername ?? record.memberId,
    meta: { attentionId: id, memberId: record.memberId },
  });
  refresh(record.memberId);
}
