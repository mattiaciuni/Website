"use server";

import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function markNotificationRead(id: string) {
  const user = await assertUser();
  await prisma.notification.updateMany({
    where: { id, userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/dashboard/notifiche");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function markAllNotificationsRead() {
  const user = await assertUser();
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/dashboard/notifiche");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function deleteNotification(id: string) {
  const user = await assertUser();
  await prisma.notification.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/dashboard/notifiche");
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function clearReadNotifications() {
  const user = await assertUser();
  await prisma.notification.deleteMany({ where: { userId: user.id, readAt: { not: null } } });
  revalidatePath("/dashboard/notifiche");
  revalidatePath("/dashboard");
  return { ok: true as const };
}
