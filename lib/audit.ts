import "server-only";

import { prisma } from "@/lib/db";
import { headers } from "next/headers";

export async function logAudit(options: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}) {
  let ip = options.ip ?? null;
  let userAgent = options.userAgent ?? null;
  if (!ip || !userAgent) {
    try {
      const h = await headers();
      ip = ip || h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
      userAgent = userAgent || h.get("user-agent")?.slice(0, 250) || null;
    } catch {
      /* noop */
    }
  }

  try {
    await prisma.auditLog.create({
      data: {
        actorId: options.actorId ?? null,
        action: options.action,
        entityType: options.entityType,
        entityId: options.entityId ?? null,
        meta: JSON.stringify(options.meta ?? {}),
        ip,
        userAgent,
      },
    });
  } catch {
    /* il log non deve bloccare l'operazione */
  }
}
