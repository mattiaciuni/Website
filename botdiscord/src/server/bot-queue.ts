import { db } from "@/lib/db";
import { json } from "@/lib/json";
import type { SessionUser } from "@/lib/auth";

/**
 * Accoda un'operazione che richiede il bot Discord (unico processo con accesso
 * all'API Discord). Il bot la esegue entro pochi secondi e ne registra l'esito.
 */
export async function enqueueBotCommand(
  type: string,
  payload: Record<string, unknown>,
  actor: Pick<SessionUser, "displayName" | "email">,
): Promise<string> {
  const command = await db.botCommand.create({
    data: {
      type,
      payload: json({ ...payload, actorTag: `${actor.displayName} (${actor.email})` }),
      createdBy: actor.email,
    },
  });
  return command.id;
}
