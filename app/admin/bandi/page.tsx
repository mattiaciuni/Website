import Link from "next/link";
import { ListChecks } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { Table } from "@/components/ui/table";
import { NewTenderButton, TenderRowActions } from "@/components/admin/tender-editor";

export const dynamic = "force-dynamic";

export default async function AdminTendersPage() {
  await requirePermission("tenders.view");

  const tenders = await prisma.tender.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      _count: { select: { questions: true, applications: true } },
    },
  });

  return (
    <div>
      <PageHeader
        eyebrow="Contenuti"
        title="Bandi"
        description="Gestisci i bandi pubblici, le domande e la disponibilità dei posti."
        actions={<NewTenderButton />}
      />

      {tenders.length === 0 ? (
        <EmptyState icon={ListChecks} title="Nessun bando" description="Crea il primo bando per iniziare." />
      ) : (
        <Table>
          <thead>
            <tr>
              <th>Bando</th>
              <th>Categoria</th>
              <th>Domande</th>
              <th>Candidature</th>
              <th>Posti</th>
              <th>Chiusura</th>
              <th>Stato</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tenders.map((tender) => (
              <tr key={tender.id}>
                <td>
                  <Link href={`/admin/bandi/${tender.id}`} className="font-medium text-slate-200 hover:text-brand-300">
                    {tender.name}
                  </Link>
                  <p className="text-[10px] text-slate-600">/bandi/{tender.slug}</p>
                </td>
                <td className="text-[11.5px] text-slate-400">{tender.category}</td>
                <td className="text-[11.5px] text-slate-400">{tender._count.questions}</td>
                <td className="text-[11.5px] text-slate-400">{tender._count.applications}</td>
                <td className="text-[11.5px] text-slate-400">{tender.slots}</td>
                <td className="text-[11.5px] text-slate-400">
                  {tender.closesAt ? formatDate(tender.closesAt) : "—"}
                </td>
                <td>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={statusTone(tender.status)} dot>
                      {humanStatus(tender.status)}
                    </Badge>
                    {!tender.isActive && <Badge tone="neutral">nascosto</Badge>}
                  </div>
                </td>
                <td>
                  <div className="flex items-center justify-end gap-2">
                    <TenderRowActions id={tender.id} status={tender.status} />
                    <Link
                      href={`/admin/bandi/${tender.id}`}
                      className="rounded-lg bg-brand-500/10 px-2.5 py-1 text-[11px] font-medium text-brand-300 hover:bg-brand-500/15"
                    >
                      Modifica
                    </Link>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
