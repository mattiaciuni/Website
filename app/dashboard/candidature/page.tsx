import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Clock,
  FileText,
  LayoutGrid,
  Sparkles,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { openTenderWhere } from "@/lib/tenders";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export default async function ApplicationsPage() {
  const user = await requireUser("/dashboard/candidature");

  const [applications, openTenders] = await Promise.all([
    prisma.tenderApplication.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      include: {
        tender: { select: { name: true, slug: true, category: true, slots: true } },
        _count: { select: { answers: true } },
      },
    }),
    prisma.tender.findMany({
      where: openTenderWhere(),
      orderBy: { sortOrder: "asc" },
      select: { id: true, name: true, slug: true, category: true, shortDescription: true },
    }),
  ]);

  const appliedTenderIds = new Set(applications.map((a) => a.tenderId));
  const available = openTenders.filter((t) => !appliedTenderIds.has(t.id));

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Le tue candidature"
        description="Tutte le candidature inviate ai bandi di Riverside RP, con numero, stato e dettagli."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Candidature" }]}
        actions={
          <Link href="/bandi" className={buttonClass({ variant: "secondary", size: "sm" })}>
            <LayoutGrid className="h-4 w-4" /> Sfoglia i bandi
          </Link>
        }
      />

      {applications.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nessuna candidatura inviata"
          description="Scegli un bando aperto, compila il modulo dedicato e invia la tua candidatura. Puoi salvare la bozza e riprenderla quando vuoi."
          action={
            <Link href="/bandi" className={buttonClass({ size: "sm" })}>
              Esplora i bandi <ArrowRight className="h-4 w-4" />
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {applications.map((app) => (
            <div key={app.id} className="glass rounded-2xl p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="brand">{app.tender.category}</Badge>
                    <Badge tone={statusTone(app.status)} dot>
                      {humanStatus(app.status)}
                    </Badge>
                    {app.status === "DRAFT" && (
                      <span className="flex items-center gap-1 text-[10.5px] text-slate-500">
                        <Clock className="h-3 w-3" /> bozza
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-[15px] font-semibold text-white">{app.tender.name}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500">
                    <span className="font-mono text-slate-400">{app.applicationNumber}</span>
                    <span className="flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" />
                      {app.submittedAt
                        ? `Inviata ${formatDate(app.submittedAt, true)}`
                        : `Aggiornata ${formatDate(app.updatedAt, true)}`}
                    </span>
                    <span className="flex items-center gap-1">
                      <FileText className="h-3 w-3" /> {app._count.answers} risposte
                    </span>
                  </div>
                  {app.reviewNotes && (
                    <p className="mt-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px] leading-relaxed text-slate-400">
                      <span className="font-medium text-slate-300">Nota staff: </span>
                      {app.reviewNotes}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Link
                    href={`/dashboard/candidature/${app.tender.slug}`}
                    className={buttonClass({
                      variant: app.status === "DRAFT" ? "primary" : "secondary",
                      size: "sm",
                    })}
                  >
                    {app.status === "DRAFT" ? "Riprendi bozza" : "Apri"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {available.length > 0 && (
        <section className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white">
              <Sparkles className="h-4 w-4 text-brand-400" /> Bandi a cui puoi candidarti
            </h2>
            <Link href="/bandi" className="text-[12px] font-medium text-brand-400 hover:text-brand-300">
              Vedi tutti
            </Link>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {available.slice(0, 6).map((tender) => (
              <Link
                key={tender.id}
                href={`/dashboard/candidature/${tender.slug}`}
                className="group rounded-xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-brand-500/30 hover:bg-white/[0.035]"
              >
                <Badge tone="neutral">{tender.category}</Badge>
                <p className="mt-2 text-[13px] font-semibold text-white group-hover:text-brand-200">
                  {tender.name}
                </p>
                <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-500">
                  {tender.shortDescription}
                </p>
                <span className="mt-3 inline-flex items-center gap-1 text-[11.5px] font-medium text-brand-400">
                  Candidati <ArrowRight className="h-3 w-3" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {user.verificationStatus !== "VERIFIED" && (
        <Alert tone="warning" className="mt-6">
          La verifica Discord è necessaria per inviare le candidature.{" "}
          <Link href="/dashboard" className="font-medium underline underline-offset-2">
            Completa la verifica
          </Link>
          .
        </Alert>
      )}
    </div>
  );
}
