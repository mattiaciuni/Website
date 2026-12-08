import { Bell, CircleCheck, CircleSlash, CircleX, Download } from "lucide-react";
import { requirePermission, hasPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { Pagination, Table } from "@/components/ui/table";
import { NotificationTest } from "@/components/admin/notification-test";

export const dynamic = "force-dynamic";

const CHANNELS = ["admin", "applications", "whitelist", "ems", "lspd", "dm"];
const STATUSES = ["SENT", "FAILED", "SKIPPED"];
const PER_PAGE = 30;

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ channel?: string; status?: string; q?: string; page?: string }>;
}) {
  const actor = await requirePermission("notifications.view");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const channel = CHANNELS.includes(params.channel ?? "") ? params.channel! : "";
  const status = STATUSES.includes(params.status ?? "") ? params.status! : "";
  const q = params.q?.trim() ?? "";

  const where = {
    ...(channel ? { channel } : {}),
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { event: { contains: q } },
            { reference: { contains: q } },
            { error: { contains: q } },
          ],
        }
      : {}),
  };

  const [total, logs, sent, failed, skipped] = await Promise.all([
    prisma.notificationLog.count({ where }),
    prisma.notificationLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: { user: { select: { username: true, globalName: true } } },
    }),
    prisma.notificationLog.count({ where: { status: "SENT" } }),
    prisma.notificationLog.count({ where: { status: "FAILED" } }),
    prisma.notificationLog.count({ where: { status: "SKIPPED" } }),
  ]);

  const stats = [
    { label: "Inviate", value: sent, icon: CircleCheck, tone: "text-emerald-300" },
    { label: "Fallite", value: failed, icon: CircleX, tone: "text-red-300" },
    { label: "Saltate", value: skipped, icon: CircleSlash, tone: "text-amber-300" },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Sistema"
        title="Notifiche Discord"
        description="Log degli invii verso webhook e DM. Le credenziali restano esclusivamente lato server."
        actions={
          hasPermission(actor, "data.export") ? (
            <a
              href="/api/admin/export?type=notifications"
              className={buttonClass({ variant: "secondary", size: "sm" })}
            >
              <Download className="h-4 w-4" /> Esporta CSV
            </a>
          ) : undefined
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {stats.map((stat) => (
          <div key={stat.label} className="glass flex items-center gap-3 rounded-xl p-3.5">
            <stat.icon className={`h-5 w-5 ${stat.tone}`} />
            <div>
              <p className="text-lg font-semibold leading-none text-white">{stat.value}</p>
              <p className="text-[10.5px] text-slate-500">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mb-5 grid gap-5 xl:grid-cols-[1fr_360px]">
        <div>
          <form className="glass mb-4 flex flex-wrap items-end gap-3 rounded-2xl p-4">
            <label className="min-w-[180px] flex-1">
              <span className="label-base mb-1 block">Cerca</span>
              <input
                name="q"
                defaultValue={q}
                placeholder="Evento, riferimento, errore…"
                className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
              />
            </label>
            <label>
              <span className="label-base mb-1 block">Canale</span>
              <select
                name="channel"
                defaultValue={channel}
                className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
              >
                <option value="">Tutti</option>
                {CHANNELS.map((value) => (
                  <option key={value} value={value}>
                    {value.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label-base mb-1 block">Esito</span>
              <select
                name="status"
                defaultValue={status}
                className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
              >
                <option value="">Tutti</option>
                {STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={buttonClass({ size: "sm" })}>
              Filtra
            </button>
          </form>

          <p className="mb-3 text-[12px] text-slate-500">{total} voci nel log.</p>

          {logs.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="Nessuna notifica registrata"
              description="Gli invii verso Discord compariranno qui."
            />
          ) : (
            <>
              <Table>
                <thead>
                  <tr>
                    <th>Canale</th>
                    <th>Evento</th>
                    <th>Destinatario</th>
                    <th>Riferimento</th>
                    <th>Data</th>
                    <th>Esito</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="text-[11px] font-semibold uppercase text-slate-300">
                        {log.channel}
                      </td>
                      <td>
                        <p className="text-[12px] text-slate-300">{log.event}</p>
                        {log.error && (
                          <p className="max-w-[260px] truncate text-[10px] text-red-400/80" title={log.error}>
                            {log.error}
                          </p>
                        )}
                      </td>
                      <td className="text-[11.5px] text-slate-400">
                        {log.user ? log.user.globalName || log.user.username : "—"}
                      </td>
                      <td className="max-w-[150px] truncate font-mono text-[10.5px] text-slate-500">
                        {log.reference || "—"}
                      </td>
                      <td className="text-[11px] text-slate-500">{formatDate(log.createdAt, true)}</td>
                      <td>
                        <Badge
                          tone={
                            log.status === "SENT" ? "success" : log.status === "FAILED" ? "danger" : "warning"
                          }
                          dot
                        >
                          {log.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination
                page={page}
                totalPages={Math.max(1, Math.ceil(total / PER_PAGE))}
                basePath="/admin/notifiche"
                searchParams={{ channel, status, q }}
              />
            </>
          )}
        </div>

        <NotificationTest />
      </div>
    </div>
  );
}
