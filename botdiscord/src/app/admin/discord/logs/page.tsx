import Link from "next/link";
import type { LogType, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { formatDateTime, LOG_TYPE_LABELS, MODULE_LABELS, truncate } from "@/lib/format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 100;

function buildQuery(params: Record<string, string | undefined>, overrides: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...params, ...overrides })) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; module?: string; q?: string; from?: string; to?: string; page?: string }>;
}) {
  await requireUser("discord.logs");
  const params = await searchParams;
  const page = Math.max(Number(params.page ?? "0") || 0, 0);

  const where: Prisma.LogEntryWhereInput = {};
  if (params.type) where.type = params.type as LogType;
  if (params.module) where.module = params.module;
  if (params.q) {
    where.OR = [
      { description: { contains: params.q, mode: "insensitive" } },
      { action: { contains: params.q, mode: "insensitive" } },
      { actorTag: { contains: params.q, mode: "insensitive" } },
      { targetTag: { contains: params.q, mode: "insensitive" } },
    ];
  }
  const from = params.from ? new Date(params.from) : null;
  const to = params.to ? new Date(`${params.to}T23:59:59`) : null;
  if (from || to) {
    where.createdAt = {
      ...(from && !Number.isNaN(from.getTime()) ? { gte: from } : {}),
      ...(to && !Number.isNaN(to.getTime()) ? { lte: to } : {}),
    };
  }

  const [logs, total, modules] = await Promise.all([
    db.logEntry.findMany({ where, orderBy: { createdAt: "desc" }, skip: page * PAGE_SIZE, take: PAGE_SIZE }),
    db.logEntry.count({ where }),
    db.logEntry.groupBy({ by: ["module"], _count: { _all: true }, orderBy: { module: "asc" } }),
  ]);

  const exportQuery = new URLSearchParams();
  for (const key of ["type", "module", "q", "from", "to"] as const) {
    if (params[key]) exportQuery.set(key, params[key]!);
  }
  const exportHref = `/api/logs/export${exportQuery.toString() ? `?${exportQuery.toString()}` : ""}`;
  const filterParams = { type: params.type, module: params.module, q: params.q, from: params.from, to: params.to };

  return (
    <>
      <PageHeader
        title="Log centralizzato"
        description="Audit trail completo: ticket, staff, utenti, sistema e moderazione."
        actions={
          <a href={exportHref} className="btn">
            Esporta CSV
          </a>
        }
      />

      <Card tight>
        <div style={{ padding: 12, borderBottom: "1px solid var(--border)" }}>
          <form method="get" className="row">
            <select name="type" defaultValue={params.type ?? ""} aria-label="Tipo">
              <option value="">Tutti i tipi</option>
              {Object.entries(LOG_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select name="module" defaultValue={params.module ?? ""} aria-label="Modulo">
              <option value="">Tutti i moduli</option>
              {modules.map((entry) => (
                <option key={entry.module} value={entry.module}>
                  {MODULE_LABELS[entry.module]?.label ?? entry.module} ({entry._count._all})
                </option>
              ))}
            </select>
            <input type="date" name="from" defaultValue={params.from ?? ""} aria-label="Dal" />
            <input type="date" name="to" defaultValue={params.to ?? ""} aria-label="Al" />
            <input type="search" name="q" defaultValue={params.q ?? ""} placeholder="Cerca descrizione o utente" style={{ minWidth: 200 }} />
            <button type="submit" className="btn sm primary">
              Filtra
            </button>
            <Link href="/admin/discord/logs" className="btn sm ghost">
              Azzera
            </Link>
          </form>
        </div>

        {logs.length === 0 ? (
          <Empty>Nessun evento corrisponde ai filtri.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Tipo</th>
                  <th>Modulo</th>
                  <th>Azione</th>
                  <th>Descrizione</th>
                  <th>Operatore</th>
                  <th>Utente</th>
                  <th>Evento</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{formatDateTime(log.createdAt)}</td>
                    <td>
                      <Badge tone={log.type === "SYSTEM" ? "danger" : log.type === "MODERATION" ? "warn" : "neutral"}>
                        {LOG_TYPE_LABELS[log.type] ?? log.type}
                      </Badge>
                    </td>
                    <td className="small">{MODULE_LABELS[log.module]?.label ?? log.module}</td>
                    <td>{log.action}</td>
                    <td className="small">{truncate(log.description, 140)}</td>
                    <td className="small muted">{log.actorTag ?? "—"}</td>
                    <td className="small muted">{log.targetTag ?? log.targetId ?? "—"}</td>
                    <td className="mono-cell muted">{log.eventId.slice(0, 8)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="row" style={{ padding: 12, borderTop: "1px solid var(--border)" }}>
          <span className="muted small">
            {total} eventi · pagina {page + 1}
          </span>
          <span className="spacer" />
          {page > 0 ? (
            <Link href={`/admin/discord/logs${buildQuery(filterParams, { page: page - 1 })}`} className="btn sm">
              Precedente
            </Link>
          ) : null}
          {(page + 1) * PAGE_SIZE < total ? (
            <Link href={`/admin/discord/logs${buildQuery(filterParams, { page: page + 1 })}`} className="btn sm">
              Successiva
            </Link>
          ) : null}
        </div>
      </Card>
    </>
  );
}
