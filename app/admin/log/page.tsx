import { Download, Search, SlidersHorizontal } from "lucide-react";
import { requirePermission, hasPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, parseJson } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { Pagination, Table } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const PER_PAGE = 40;

function metaSummary(raw: string) {
  const meta = parseJson<Record<string, unknown>>(raw, {});
  const entries = Object.entries(meta).filter(([, value]) => value !== null && value !== undefined && value !== "");
  if (entries.length === 0) return "—";
  return entries
    .slice(0, 4)
    .map(([key, value]) => `${key}: ${String(value).slice(0, 60)}`)
    .join(" · ");
}

export default async function AdminAuditLogPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; entity?: string; page?: string }>;
}) {
  const actor = await requirePermission("logs.view");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const q = params.q?.trim() ?? "";
  const entity = params.entity?.trim() ?? "";

  const where = {
    ...(entity ? { entityType: entity } : {}),
    ...(q
      ? {
          OR: [
            { action: { contains: q } },
            { entityId: { contains: q } },
            { actor: { username: { contains: q } } },
            { actor: { globalName: { contains: q } } },
          ],
        }
      : {}),
  };

  const [total, logs, entityTypes] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: { actor: { select: { username: true, globalName: true } } },
    }),
    prisma.auditLog.findMany({
      distinct: ["entityType"],
      select: { entityType: true },
      orderBy: { entityType: "asc" },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Sistema"
        title="Registro operazioni"
        description="Audit log immutabile delle azioni amministrative: chi ha fatto cosa, su quale entità e quando."
        actions={
          hasPermission(actor, "data.export") ? (
            <a
              href="/api/admin/export?type=audit"
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              <Download className="h-4 w-4" /> Esporta CSV
            </a>
          ) : undefined
        }
      />

      <form className="glass mb-5 flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="min-w-[200px] flex-1">
          <span className="label-base mb-1 block">Cerca</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Azione, ID entità, operatore…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
            />
          </div>
        </label>
        <label>
          <span className="label-base mb-1 block">Entità</span>
          <select
            name="entity"
            defaultValue={entity}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutte</option>
            {entityTypes.map((item) => (
              <option key={item.entityType} value={item.entityType}>
                {item.entityType}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClass({ size: "sm" })}>
          Filtra
        </button>
      </form>

      <p className="mb-3 text-[12px] text-slate-500">
        {total} operazioni registrate{q || entity ? " con i filtri attuali" : ""}.
      </p>

      {logs.length === 0 ? (
        <EmptyState
          icon={SlidersHorizontal}
          title="Nessuna operazione"
          description="Le azioni amministrative compariranno qui."
        />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Operatore</th>
                <th>Azione</th>
                <th>Entità</th>
                <th>Dettagli</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="whitespace-nowrap text-[11px] text-slate-500">
                    {formatDate(log.createdAt, true)}
                  </td>
                  <td className="text-[11.5px] text-slate-300">
                    {log.actor ? log.actor.globalName || log.actor.username : "sistema"}
                  </td>
                  <td>
                    <Badge tone="brand">{log.action}</Badge>
                  </td>
                  <td className="text-[11px] text-slate-400">
                    <span className="block">{log.entityType}</span>
                    <span className="block max-w-[140px] truncate font-mono text-[9.5px] text-slate-600">
                      {log.entityId || "—"}
                    </span>
                  </td>
                  <td className="max-w-[320px] text-[10.5px] leading-relaxed text-slate-500">
                    {metaSummary(log.meta)}
                  </td>
                  <td className="font-mono text-[10px] text-slate-600">{log.ip || "—"}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / PER_PAGE))}
            basePath="/admin/log"
            searchParams={{ q, entity }}
          />
        </>
      )}
    </div>
  );
}
