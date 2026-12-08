import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Paperclip, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, parseJson, statusTone } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { ReviewActions } from "@/components/admin/review-actions";
import { AdminNotesPanel } from "@/components/admin/notes-panel";

export const dynamic = "force-dynamic";

type Attachment = { url: string; name: string; size: number };

export default async function AdminApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("applications.view");
  const { id } = await params;

  const application = await prisma.tenderApplication.findUnique({
    where: { id },
    include: {
      tender: true,
      user: {
        include: {
          notes: { orderBy: { createdAt: "desc" }, include: { author: true } },
          roles: { include: { role: true } },
        },
      },
      answers: { orderBy: { order: "asc" } },
      reviewer: { select: { username: true, globalName: true } },
    },
  });

  if (!application) notFound();

  const [approvedCount, background] = await Promise.all([
    prisma.tenderApplication.count({
      where: { tenderId: application.tenderId, status: "APPROVED" },
    }),
    prisma.background.findFirst({
      where: { userId: application.userId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, status: true },
    }),
  ]);

  const attachments = parseJson<Attachment[]>(application.attachments, []);

  return (
    <div>
      <Link
        href="/admin/candidature"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Torna alle candidature
      </Link>

      <PageHeader
        eyebrow={application.tender.category}
        title={`${application.icName ?? ""} ${application.icSurname ?? ""}`.trim() || application.applicationNumber}
        description={`${application.tender.name} · ${application.applicationNumber} · inviata ${formatDate(application.submittedAt, true)}`}
        actions={
          <Badge tone={statusTone(application.status)} dot>
            {humanStatus(application.status)}
          </Badge>
        }
      />

      {application.status === "APPROVED" && approvedCount > application.tender.slots && (
        <Alert tone="warning" className="mb-5">
          Sono state approvate più candidature dei posti disponibili ({approvedCount}/
          {application.tender.slots}).
        </Alert>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="text-[14.5px] font-semibold text-white">Dati del candidato</h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                { label: "Nome IC", value: `${application.icName ?? "—"} ${application.icSurname ?? ""}` },
                { label: "Nome OOC", value: application.oocName ?? "—" },
                { label: "Età", value: application.age ?? "—" },
                { label: "Ore RP", value: application.rpHours ?? "—" },
                { label: "Discord", value: `@${application.discordUsername}` },
                { label: "Email", value: application.user.email ?? "—" },
                { label: "Disponibilità", value: application.availability ?? "—" },
                { label: "Stato bando", value: `${application.tender.status} · ${approvedCount}/${application.tender.slots} posti` },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</dt>
                  <dd className="mt-0.5 text-[12.5px] text-slate-200">{String(item.value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Steam Hex</p>
                <p className="mt-0.5 break-all font-mono text-[11.5px] text-slate-300">
                  {application.steamHex ?? "—"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Background</p>
                {background ? (
                  <Link
                    href={`/admin/background/${background.id}`}
                    className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-brand-400 hover:text-brand-300"
                  >
                    {humanStatus(background.status)} <ExternalLink className="h-3 w-3" />
                  </Link>
                ) : (
                  <p className="mt-0.5 text-[12px] text-slate-500">Non inviato</p>
                )}
              </div>
            </div>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="text-[14.5px] font-semibold text-white">Risposte</h2>
            <div className="mt-4 space-y-3">
              {application.answers.map((answer, index) => (
                <div key={answer.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <p className="text-[12.5px] font-semibold text-slate-200">
                    {index + 1}. {answer.questionLabel}
                  </p>
                  <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-300">
                    {answer.answer || "—"}
                  </p>
                </div>
              ))}
              {application.answers.length === 0 && (
                <p className="text-[12px] text-slate-500">Nessuna risposta registrata.</p>
              )}
            </div>
          </section>

          {attachments.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
                <Paperclip className="h-4 w-4 text-brand-400" /> Allegati
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {attachments.map((file) => (
                  <li key={file.url}>
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11.5px] text-slate-300 transition hover:border-brand-500/30 hover:text-white"
                    >
                      <Paperclip className="h-3 w-3" /> {file.name}
                      <span className="text-[10px] text-slate-600">
                        {(file.size / 1024).toFixed(0)} KB
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(application.previousExperience || application.motivation || application.skills) && (
            <section className="glass rounded-2xl p-5">
              <h2 className="text-[14.5px] font-semibold text-white">Motivazione e competenze</h2>
              <div className="mt-3 space-y-3 text-[12.5px] leading-relaxed text-slate-300">
                {application.previousExperience && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Esperienze precedenti</p>
                    <p className="mt-1 whitespace-pre-line">{application.previousExperience}</p>
                  </div>
                )}
                {application.motivation && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Motivazione</p>
                    <p className="mt-1 whitespace-pre-line">{application.motivation}</p>
                  </div>
                )}
                {application.skills && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Competenze</p>
                    <p className="mt-1 whitespace-pre-line">{application.skills}</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {application.reviewNotes && (
            <Alert tone={application.status === "REJECTED" ? "danger" : "info"} title="Ultima nota inviata">
              {application.reviewNotes}
            </Alert>
          )}
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-white">{application.tender.name}</h2>
                <p className="text-[11px] text-slate-500">{application.tender.category}</p>
              </div>
              <span className="flex items-center gap-1 rounded-lg bg-white/[0.04] px-2 py-1 text-[11px] text-slate-300">
                <Users className="h-3 w-3" /> {approvedCount}/{application.tender.slots}
              </span>
            </div>
            <Link
              href={`/admin/bandi/${application.tenderId}`}
              className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-brand-400 hover:text-brand-300"
            >
              Gestisci bando <ExternalLink className="h-3 w-3" />
            </Link>
          </section>

          <ReviewActions
            kind="tender"
            id={application.id}
            currentStatus={humanStatus(application.status)}
            currentNotes={application.reviewNotes}
          />

          <AdminNotesPanel
            userId={application.userId}
            canDelete
            notes={application.user.notes.map((note) => ({
              id: note.id,
              body: note.content,
              createdAt: formatDate(note.createdAt, true),
              authorName: note.author.globalName || note.author.username,
            }))}
          />
        </div>
      </div>
    </div>
  );
}
