"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertPermission } from "@/lib/auth";
import { panelLog } from "@/server/panel-log";
import { enqueueBotCommand } from "@/server/bot-queue";
import { splitIds } from "@/lib/forms";
import { fdBool, fdNumber, fdOptional, fdText } from "@/lib/formdata";
import { json } from "@/lib/json";

function refresh(): void {
  revalidatePath("/admin/discord/verification");
  revalidatePath("/admin/users");
  revalidatePath("/admin");
}

function roleIdOrNull(formData: FormData, key: string): string | null {
  const value = fdOptional(formData, key);
  if (!value) return null;
  if (!/^\d{15,25}$/.test(value)) throw new Error(`ID ruolo non valido per ${key}.`);
  return value;
}

export async function saveVerificationConfigAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const before = await db.verificationConfig.findUnique({ where: { id: "main" } });

  const requirements = {
    minAccountAgeDays: Math.max(fdNumber(formData, "minAccountAgeDays", 0), 0),
    requireAvatar: fdBool(formData, "requireAvatar"),
  };

  const data = {
    enabled: fdBool(formData, "enabled"),
    unverifiedRoleId: roleIdOrNull(formData, "unverifiedRoleId"),
    verifiedRoleId: roleIdOrNull(formData, "verifiedRoleId"),
    awaitingWhitelistRoleId: roleIdOrNull(formData, "awaitingWhitelistRoleId"),
    whitelistRoleId: roleIdOrNull(formData, "whitelistRoleId"),
    initialRoleIds: splitIds(fdText(formData, "initialRoleIds")),
    removeUnverifiedOnVerify: fdBool(formData, "removeUnverifiedOnVerify"),
    restoreOnRejoin: fdBool(formData, "restoreOnRejoin"),
    requirements: json(requirements),
  };

  await db.verificationConfig.upsert({
    where: { id: "main" },
    create: { id: "main", ...data },
    update: data,
  });

  await panelLog({
    type: "STAFF",
    module: "verification",
    action: "Configurazione verifica aggiornata",
    description: `UNVERIFIED ${data.unverifiedRoleId ?? "—"}, VERIFIED ${data.verifiedRoleId ?? "—"}, ATTESA WHITELIST ${data.awaitingWhitelistRoleId ?? "—"}.`,
    actor,
    meta: {
      before: before
        ? {
            unverifiedRoleId: before.unverifiedRoleId,
            verifiedRoleId: before.verifiedRoleId,
            awaitingWhitelistRoleId: before.awaitingWhitelistRoleId,
            enabled: before.enabled,
          }
        : null,
      after: {
        unverifiedRoleId: data.unverifiedRoleId,
        verifiedRoleId: data.verifiedRoleId,
        awaitingWhitelistRoleId: data.awaitingWhitelistRoleId,
        enabled: data.enabled,
      },
    },
  });
  refresh();
}

export async function manualVerifyAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const memberId = fdText(formData, "memberId");
  const member = await db.member.findUnique({ where: { id: memberId } });
  if (!member?.discordId) throw new Error("Profilo senza Discord ID: impossibile verificare.");

  await enqueueBotCommand(
    "MANUAL_VERIFY",
    { memberId, discordId: member.discordId, actorTag: `${actor.displayName} (${actor.email})` },
    actor,
  );
  await panelLog({
    type: "STAFF",
    module: "verification",
    action: "Verifica manuale richiesta",
    description: `Verifica manuale di ${member.discordUsername ?? member.discordId} richiesta dal pannello.`,
    actor,
    targetId: member.discordId,
    targetTag: member.discordUsername ?? member.discordId,
    meta: { memberId },
  });
  refresh();
}

export async function resetVerificationAction(formData: FormData): Promise<void> {
  const actor = await assertPermission("discord.configuration");
  const memberId = fdText(formData, "memberId");
  const member = await db.member.findUnique({ where: { id: memberId } });
  if (!member) throw new Error("Profilo non trovato.");

  await db.member.update({
    where: { id: memberId },
    data: { verificationStatus: "NONE", verifiedAt: null, unverifiedAt: new Date() },
  });
  await panelLog({
    type: "STAFF",
    module: "verification",
    action: "Verifica reimpostata",
    description: `Verifica azzerata per ${member.discordUsername ?? member.id}; il bot riassegnerà UNVERIFIED al prossimo accesso.`,
    actor,
    targetId: member.discordId ?? member.id,
    meta: { memberId, before: member.verifiedAt, after: null },
  });
  refresh();
}
