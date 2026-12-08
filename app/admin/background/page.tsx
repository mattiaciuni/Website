import Link from "next/link";
import { Download, FileText, Search } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { Pagination, Table } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const STATUSES = ["SUBMITTED", "IN_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "DRAFT"];
const PER_PAGE = 20;

export default async function AdminBackgroundPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  await requirePermission("backgrounds.view");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const q = params.q?.trim() ?? "";
  const status = params.status && STATUSES.includes(params.status) ? params.status : "";

  const where = {
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { user: { username: { contains: q } } },
            { user: { email: { contains: q } } },
            { user: { steamHex: { contains: q } } },
          ],
        }
      : {}),
  };

  const [total, backgrounds] = await Promise.all([
    prisma.background.count({ where }),
    prisma.background.findMany({
      where,
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: { user: { select: { username: true, email: true, steamHex: true, isSuspended: true } } },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Moderazione"
        title="Background"
        description="Valuta le storie dei personaggi. L'approvazione sblocca il percorso di whitelist."
        actions={
          <Link
            href={`/api/admin/export?type=background${status ? `&status=${status}` : ""}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-4 w-4" /> Esporta CSV
          </Link>
        }
      />

      <form className="glass mb-5 flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="min-w-[220px] flex-1">
          <span className="label-base mb-1 block">Cerca</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Username, email, Steam Hex…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
            />
          </div>
        </label>
        <label>
          <span className="label-base mb-1 block">Stato</span>
          <select
            name="status"
            defaultValue={status}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanStatus(value)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClass({ size: "sm" })}>
          Filtra
        </button>
      </form>

      <p className="mb-3 text-[12px] text-slate-500">{total} background trovati.</p>

      {backgrounds.length === 0 ? (
        <EmptyState icon={FileText} title="Nessun background trovato" description="Modifica i filtri di ricerca." />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th>Utente</th>
                <th>Steam Hex</th>
                <th>Versione</th>
                <th>Aggiornato</th>
                <th>Stato</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {backgrounds.map((background) => (
                <tr key={background.id}>
                  <td>
                    <p className="font-medium text-slate-200">@{background.user.username}</p>
                    <p className="text-[10.5px] text-slate-500">{background.user.email || "—"}</p>
                    {background.user.isSuspended && (
                      <span className="text-[10px] font-medium text-red-400">account sospeso</span>
                    )}
                  </td>
                  <td className="font-mono text-[11px] text-slate-400">
                    {background.user.steamHex || "—"}
                  </td>
                  <td className="text-[11.5px] text-slate-400">v{background.version}</td>
                  <td className="text-[11.5px] text-slate-400">{formatDate(background.updatedAt, true)}</td>
                  <td>
                    <Badge tone={statusTone(background.status)} dot>
                      {humanStatus(background.status)}
                    </Badge>
                  </td>
                  <td className="text-right">
                    <Link
                      href={`/admin/background/${background.id}`}
                      className="text-[11.5px] font-medium text-brand-400 hover:text-brand-300"
                    >
                      Valuta
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination
            page={page}
            totalPages={Math.max(1, Math.ceil(total / PER_PAGE))}
            basePath="/admin/background"
            searchParams={{ q, status }}
          />
        </>
      )}
    </div>
  );
}
