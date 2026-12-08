import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { toCsv } from "@/lib/format";
import { panelLog } from "@/server/panel-log";
import { logFilters } from "@/lib/log-filters";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response("Non autorizzato", { status: 401 });
  if (!hasPermission(user.permissions, "admin.logs.view")) return new Response("Permesso negato", { status: 403 });

  const params = new URL(request.url).searchParams;
  const where = logFilters(params);

  const entries = await db.logEntry.findMany({ where, orderBy: { createdAt: "desc" }, take: 5000 });
  const csv = toCsv(
    entries.map((entry) => ({
      eventId: entry.eventId,
      data: entry.createdAt.toISOString(),
      tipo: entry.type,
      modulo: entry.module,
      azione: entry.action,
      descrizione: entry.description,
      operatore: entry.actorTag ?? "",
      utente: entry.targetTag ?? "",
      utenteId: entry.targetId ?? "",
    })),
    ["eventId", "data", "tipo", "modulo", "azione", "descrizione", "operatore", "utente", "utenteId"],
  );

  await panelLog({
    type: "STAFF",
    module: "logging",
    action: "Esportazione log",
    description: `Esportati ${entries.length} eventi in CSV con i filtri correnti.`,
    actor: user,
    meta: { filters: Object.fromEntries(params.entries()), count: entries.length },
  });

  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="riverside-log-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
