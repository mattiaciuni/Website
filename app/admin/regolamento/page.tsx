import { ScrollText } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import {
  NewRegulationVersion,
  PublishButton,
  SectionEditor,
} from "@/components/admin/regulation-editor";

export const dynamic = "force-dynamic";

export default async function AdminRegulationPage() {
  await requirePermission("regulations.manage");

  const regulations = await prisma.regulation.findMany({
    orderBy: [{ isPublished: "desc" }, { createdAt: "desc" }],
    include: {
      sections: { orderBy: { order: "asc" } },
      _count: { select: { acceptances: true } },
    },
  });

  const published = regulations.find((regulation) => regulation.isPublished);

  return (
    <div>
      <PageHeader
        eyebrow="Contenuti"
        title="Regolamento"
        description="Gestisci le versioni del regolamento e le sezioni che gli utenti devono accettare."
        actions={<NewRegulationVersion />}
      />

      {published ? (
        <Alert tone="info" className="mb-5">
          Versione pubblicata: <strong className="text-white">v{published.version}</strong> —{" "}
          {published.title}. Le nuove versioni restano in bozza finché non vengono pubblicate.
        </Alert>
      ) : (
        <Alert tone="warning" className="mb-5">
          Nessuna versione è attualmente pubblicata. Gli utenti non possono accettare il
          regolamento finché non pubblichi una versione.
        </Alert>
      )}

      {regulations.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="Nessuna versione"
          description="Crea la prima versione del regolamento per iniziare."
        />
      ) : (
        <div className="space-y-5">
          {regulations.map((regulation) => (
            <section key={regulation.id} className="glass rounded-2xl p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-white">
                      v{regulation.version} · {regulation.title}
                    </h2>
                    <Badge tone={regulation.isPublished ? "success" : "neutral"} dot>
                      {regulation.isPublished ? "pubblicata" : "bozza"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-slate-500">
                    Creata {formatDate(regulation.createdAt, true)}
                    {regulation.publishedAt
                      ? ` · pubblicata ${formatDate(regulation.publishedAt, true)}`
                      : ""}{" "}
                    · {regulation._count.acceptances} accettazioni · {regulation.sections.length}{" "}
                    sezioni
                  </p>
                </div>
                <PublishButton id={regulation.id} isPublished={regulation.isPublished} />
              </div>

              <details className="mt-4" open={regulation.isPublished}>
                <summary className="cursor-pointer text-[11.5px] font-medium text-slate-400 transition hover:text-slate-200">
                  Mostra sezioni
                </summary>
                <div className="mt-3 space-y-3">
                  {regulation.sections.map((section, index) => (
                    <div key={section.id}>
                      <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-600">
                        Sezione {index + 1}
                      </p>
                      <SectionEditor id={section.id} title={section.title} content={section.content} />
                    </div>
                  ))}
                  {regulation.sections.length === 0 && (
                    <p className="text-[11.5px] text-slate-500">Nessuna sezione configurata.</p>
                  )}
                </div>
              </details>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
