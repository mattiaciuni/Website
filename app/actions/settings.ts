"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { assertUser, SESSION_COOKIE, hashToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";

async function currentSessionId(userId: string) {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findFirst({
    where: { tokenHash: hashToken(token), userId },
    select: { id: true },
  });
  return session?.id ?? null;
}

export async function revokeSession(sessionId: string) {
  const user = await assertUser();
  const session = await prisma.session.findFirst({
    where: { id: sessionId, userId: user.id },
    select: { id: true },
  });
  if (!session) {
    return { ok: false as const, error: "Sessione non trovata." };
  }

  const isCurrent = session.id === (await currentSessionId(user.id));

  await prisma.session.delete({ where: { id: session.id } });
  await logAudit({
    actorId: user.id,
    action: "session_revoked",
    entityType: "session",
    entityId: session.id,
    meta: { current: isCurrent },
  });

  if (isCurrent) {
    const store = await cookies();
    store.delete(SESSION_COOKIE);
    redirect("/login?revoked=1");
  }

  revalidatePath("/dashboard/impostazioni");
  return { ok: true as const };
}

export async function revokeOtherSessions() {
  const user = await assertUser();
  const current = await currentSessionId(user.id);

  const result = await prisma.session.deleteMany({
    where: { userId: user.id, ...(current ? { id: { not: current } } : {}) },
  });

  await logAudit({
    actorId: user.id,
    action: "sessions_revoked_all",
    entityType: "session",
    entityId: user.id,
    meta: { count: result.count, keptCurrent: Boolean(current) },
  });

  revalidatePath("/dashboard/impostazioni");
  return { ok: true as const, revoked: result.count };
}
