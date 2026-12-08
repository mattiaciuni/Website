import Link from "next/link";
import { ClipboardList, Download, Search } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { Pagination, Table } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const STATUSES = ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED", "DRAFT", "ARCHIVED"];
const PER_PAGE = 20;

export default async function AdminApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; tender?: string; page?: string }>;
}) {
  await requirePermission("applications.view");
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const q = params.q?.trim() ?? "";
  const status = params.status && STATUSES.includes(params.status) ? params.status : "";
  const tenderSlug = params.tender ?? "";

  const where = {
    ...(status ? { status } : {}),
    ...(tenderSlug ? { tender: { slug: tenderSlug } } : {}),
    ...(q
      ? {
          OR: [
            { applicationNumber: { contains: q } },
            { icName: { contains: q } },
            { icSurname: { contains: q } },
            { discordUsername: { contains: q } },
            { steamHex: { contains: q } },
          ],
        }
      : {}),
  };

  const [total, tenders, applications] = await Promise.all([
    prisma.tenderApplication.count({ where }),
    prisma.tender.findMany({ orderBy: { name: "asc" }, select: { slug: true, name: true } }),
    prisma.tenderApplication.findMany({
      where,
      orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        tender: { select: { name: true, category: true, slug: true, slots: true } },
        _count: { select: { answers: true } },
      },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Moderazione"
        title="Candidature ai bandi"
        description="Gestisci le candidature per attività, fazioni e servizi della città."
        actions={
          <Link
            href={`/api/admin/export?type=applications${status ? `&status=${status}` : ""}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-4 w-4" /> Esporta CSV
          </Link>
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
              placeholder="Numero, nome, Discord, Steam Hex…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
            />
          </div>
        </label>
        <label>
          <span className="label-base mb-1 block">Bando</span>
          <select
            name="tender"
            defaultValue={tenderSlug}
            className="h-9 max-w-[220px] rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti i bandi</option>
            {tenders.map((tender) => (
              <option key={tender.slug} value={tender.slug}>
                {tender.name}
              </option>
            ))}
          </select>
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

      <p className="mb-3 text-[12px] text-slate-500">{total} candidature trovate.</p>

      {applications.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nessuna candidatura trovata"
          description="Prova a modificare i filtri di ricerca."
        />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th>Numero</th>
                <th>Candidato</th>
                <th>Bando</th>
                <th>Risposte</th>
                <th>Inviata</th>
                <th>Stato</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {applications.map((application) => (
                <tr key={application.id}>
                  <td className="font-mono text-[11.5px] text-slate-400">{application.applicationNumber}</td>
                  <td>
                    <p className="font-medium text-slate-200">
                      {application.icName} {application.icSurname}
                    </p>
                    <p className="text-[10.5px] text-slate-500">@{application.discordUsername}</p>
                  </td>
                  <td>
                    <p className="text-[12px] text-slate-300">{application.tender.name}</p>
                    <p className="text-[10.5px] text-slate-500">{application.tender.category}</p>
                  </td>
                  <td className="text-[11.5px] text-slate-400">{application._count.answers}</td>
                  <td className="text-[11.5px] text-slate-400">
                    {application.submittedAt ? formatDate(application.submittedAt, true) : "—"}
                  </td>
                  <td>
                    <Badge tone={statusTone(application.status)} dot>
                      {humanStatus(application.status)}
                    </Badge>
                  </td>
                  <td className="text-right">
                    <Link
                      href={`/admin/candidature/${application.id}`}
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
            basePath="/admin/candidature"
            searchParams={{ q, status, tender: tenderSlug }}
          />
        </>
      )}
    </div>
  );
}
