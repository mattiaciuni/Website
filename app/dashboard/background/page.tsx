import Link from "next/link";
import { FileText, History } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normalizeBackground } from "@/lib/validation";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { BackgroundForm } from "@/components/dashboard/background-form";

const LOCKED_STATUSES = ["SUBMITTED", "IN_REVIEW", "APPROVED"];

export default async function BackgroundPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser("/dashboard/background");

  const background = await prisma.background.findFirst({
    where: { userId: user.id },
    orderBy: [{ updatedAt: "desc" }],
    include: { revisions: { orderBy: { createdAt: "desc" }, take: 8 } },
  });

  const data = normalizeBackground(background ? JSON.parse(background.data || "{}") : {});
  const locked = Boolean(background && LOCKED_STATUSES.includes(background.status));
  const canEdit = !background || ["DRAFT", "REJECTED", "CHANGES_REQUESTED"].includes(background.status);

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Background del personaggio"
        description="Scrivi la storia del tuo personaggio. Il background è il primo passo della whitelist e viene letto dallo staff."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Background" }]}
        actions={
          background ? (
            <Badge tone={statusTone(background.status)} dot>
              {humanStatus(background.status)}
            </Badge>
          ) : (
            <Badge tone="neutral">Bozza non iniziata</Badge>
          )
        }
      />

      {params.ok && (
        <Alert tone="success" className="mb-5">
          Background inviato con successo. Lo staff lo valuterà a breve.
        </Alert>
      )}

      {background?.status === "CHANGES_REQUESTED" && background.reviewNotes && (
        <Alert tone="warning" title="Modifiche richieste" className="mb-5">
          {background.reviewNotes}
        </Alert>
      )}
      {background?.status === "REJECTED" && (
        <Alert tone="danger" title="Background rifiutato" className="mb-5">
          {background.reviewNotes ||
            "Il background è stato rifiutato. Puoi rivederlo e inviarlo nuovamente."}
        </Alert>
      )}
      {user.verificationStatus !== "VERIFIED" && canEdit && (
        <Alert tone="warning" className="mb-5">
          Puoi scrivere e salvare il background, ma per inviarlo devi prima completare la{" "}
          <Link href="/dashboard" className="font-medium underline underline-offset-2">
            verifica Discord
          </Link>
          .
        </Alert>
      )}

      {!background && (
        <div className="mb-5">
          <EmptyState
            icon={FileText}
            title="Inizia il tuo background"
            description="Compila tutti i campi. Il salvataggio è automatico: potrai riprendere quando vuoi."
          />
        </div>
      )}

      <BackgroundForm
        initialData={data}
        locked={locked}
        status={background ? humanStatus(background.status) : "Bozza"}
        reviewNotes={background?.reviewNotes ?? null}
        version={background?.version ?? 1}
      />

      {background && background.revisions.length > 0 && (
        <section className="glass mt-6 rounded-2xl p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
            <History className="h-4 w-4 text-brand-400" /> Storico invii
          </h2>
          <ul className="mt-3 space-y-2">
            {background.revisions.map((revision) => (
              <li
                key={revision.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[12px]"
              >
                <span className="text-slate-300">{revision.note || "Revisione"}</span>
                <span className="text-slate-500">{formatDate(revision.createdAt, true)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {background?.status === "APPROVED" && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-5">
          <div>
            <p className="text-[13.5px] font-semibold text-white">Background approvato</p>
            <p className="mt-1 text-[12.5px] text-slate-400">
              Puoi procedere con la richiesta di whitelist.
            </p>
          </div>
          <Link href="/dashboard/whitelist" className={buttonClass()}>
            Vai alla whitelist
          </Link>
        </div>
      )}
    </div>
  );
}
