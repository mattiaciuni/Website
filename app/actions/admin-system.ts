"use server";

import { revalidatePath } from "next/cache";
import { assertPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";

export async function purgeExpiredSessions() {
  const actor = await assertPermission("settings.manage");

  const result = await prisma.session.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });

  await logAudit({
    actorId: actor.id,
    action: "sessions_purged",
    entityType: "session",
    meta: { removed: result.count },
  });

  revalidatePath("/admin/impostazioni");
  return { ok: true as const, removed: result.count };
}

export async function purgeNotificationLogs(input: { olderThanDays: number }) {
  const actor = await assertPermission("settings.manage");
  const days = Math.max(7, Math.min(365, Math.round(input.olderThanDays) || 90));
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const result = await prisma.notificationLog.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });

  await logAudit({
    actorId: actor.id,
    action: "notification_logs_purged",
    entityType: "notification_log",
    meta: { removed: result.count, olderThanDays: days, cutoff: cutoff.toISOString() },
  });

  revalidatePath("/admin/impostazioni");
  revalidatePath("/admin/notifiche");
  return { ok: true as const, removed: result.count, days };
}
