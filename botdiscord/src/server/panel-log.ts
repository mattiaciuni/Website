import { randomUUID } from "node:crypto";
import type { LogType } from "@prisma/client";
import { db } from "@/lib/db";
import { json } from "@/lib/json";
import type { SessionUser } from "@/lib/auth";

/** Registra un'operazione eseguita dal pannello web nell'audit trail centrale. */
export async function panelLog(input: {
  type: LogType;
  module: string;
  action: string;
  description: string;
  actor: SessionUser;
  targetId?: string | null;
  targetTag?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  await db.logEntry.create({
    data: {
      eventId: randomUUID(),
      type: input.type,
      module: input.module,
      action: input.action,
      description: input.description.slice(0, 4000),
      actorId: input.actor.id,
      actorTag: `${input.actor.displayName} (${input.actor.email})`,
      targetId: input.targetId ?? null,
      targetTag: input.targetTag ?? null,
      meta: json(input.meta ?? {}),
    },
  });
}
