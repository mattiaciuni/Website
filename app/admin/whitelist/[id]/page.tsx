import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, CircleAlert, ExternalLink, ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { ReviewActions } from "@/components/admin/review-actions";
import { AdminNotesPanel } from "@/components/admin/notes-panel";
import { steamProfileUrl } from "@/lib/references";

export const dynamic = "force-dynamic";

export default async function AdminWhitelistDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("whitelist.view");
  const { id } = await params;

  const application = await prisma.whitelistApplication.findUnique({
    where: { id },
    include: {
      user: {
        include: {
          profile: true,
          roles: { include: { role: true } },
          notes: { orderBy: { createdAt: "desc" }, include: { author: true } },
          regulationAcceptances: {
            orderBy: { acceptedAt: "desc" },
            include: { regulation: { select: { version: true, title: true } } },
            take: 1,
          },
        },
      },
      answers: {
        orderBy: { order: "asc" },
        include: { question: { select: { correctAnswer: true } } },
      },
    },
  });

  if (!application) notFound();

  const [background, appointments] = await Promise.all([
    prisma.background.findFirst({
      where: { userId: application.userId },
      orderBy: { updatedAt: "desc" },
      select: { id: true, status: true, updatedAt: true },
    }),
    prisma.appointment.count({ where: { userId: application.userId } }),
  ]);

  const acceptance = application.user.regulationAcceptances[0];
  const steamUrl = steamProfileUrl(application.steamId);
  const answersCorrect = application.answers.filter((a) => a.isCorrect).length;

  return (
    <div>
      <Link
        href="/admin/whitelist"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Torna alla whitelist
      </Link>

      <PageHeader
        eyebrow="Valutazione whitelist"
        title={`${application.icName ?? ""} ${application.icSurname ?? ""}`.trim() || "Richiesta whitelist"}
        description={`${application.applicationNumber} · inviata ${formatDate(application.submittedAt, true)}`}
        actions={
          <Badge tone={statusTone(application.status)} dot>
            {humanStatus(application.status)}
          </Badge>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-brand-400" /> Dati del candidato
            </h2>
            <dl className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                { label: "Nome IC", value: `${application.icName ?? "—"} ${application.icSurname ?? ""}` },
                { label: "Nome OOC", value: application.oocName ?? "—" },
                { label: "Età reale", value: application.realAge ?? "—" },
                { label: "Età personaggio", value: application.characterAge ?? "—" },
                { label: "Ore FiveM", value: application.fivemHours ?? "—" },
                { label: "Disponibilità", value: application.weeklyAvailability ?? "—" },
                { label: "Discord", value: `@${application.discordUsername}` },
                { label: "Email", value: application.user.email ?? "—" },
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
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Steam ID</p>
                <p className="mt-0.5 flex items-center gap-2 break-all font-mono text-[11.5px] text-slate-300">
                  {application.steamId ?? "—"}
                  {steamUrl && (
                    <a href={steamUrl} target="_blank" rel="noopener noreferrer" className="text-brand-400">
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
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
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Regolamento</p>
                <p className="mt-0.5 text-[12px] text-slate-200">
                  {acceptance ? `v${acceptance.regulation.version}` : "Non accettato"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Appuntamenti</p>
                <p className="mt-0.5 text-[12px] text-slate-200">{appointments}</p>
              </div>
            </div>
          </section>

          <section className="glass rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14.5px] font-semibold text-white">Risposte al questionario</h2>
              <Badge tone={answersCorrect === application.answers.length ? "success" : "warning"}>
                {answersCorrect}/{application.answers.length} corrette in automatico
              </Badge>
            </div>
            <div className="mt-4 space-y-3">
              {application.answers.map((answer, index) => (
                <div key={answer.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[12.5px] font-semibold text-slate-200">
                      {index + 1}. {answer.questionText}
                    </p>
                    {answer.isCorrect ? (
                      <Badge tone="success">
                        <CheckCircle2 className="mr-1 h-2.5 w-2.5" /> corretta
                      </Badge>
                    ) : (
                      <Badge tone="warning">
                        <CircleAlert className="mr-1 h-2.5 w-2.5" /> da valutare
                      </Badge>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-300">
                    {answer.answer}
                  </p>
                  {answer.question?.correctAnswer && !answer.isCorrect && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-medium text-slate-500 hover:text-slate-300">
                        Mostra risposta attesa
                      </summary>
                      <p className="mt-1.5 rounded-lg border border-white/[0.06] bg-white/[0.02] p-2.5 text-[11.5px] leading-relaxed text-slate-400">
                        {answer.question.correctAnswer}
                      </p>
                    </details>
                  )}
                </div>
              ))}
            </div>
          </section>

          {(application.rpExperience || application.motivation || application.previousServers) && (
            <section className="glass rounded-2xl p-5">
              <h2 className="text-[14.5px] font-semibold text-white">Esperienza e motivazione</h2>
              <div className="mt-3 space-y-3 text-[12.5px] leading-relaxed text-slate-300">
                {application.rpExperience && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Esperienza RP</p>
                    <p className="mt-1 whitespace-pre-line">{application.rpExperience}</p>
                  </div>
                )}
                {application.previousServers && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Server precedenti</p>
                    <p className="mt-1 whitespace-pre-line">{application.previousServers}</p>
                  </div>
                )}
                {application.playedRoles && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Ruoli interpretati</p>
                    <p className="mt-1 whitespace-pre-line">{application.playedRoles}</p>
                  </div>
                )}
                {application.motivation && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Motivazione</p>
                    <p className="mt-1 whitespace-pre-line">{application.motivation}</p>
                  </div>
                )}
                {application.notes && (
                  <div>
                    <p className="text-[10.5px] uppercase tracking-wider text-slate-500">Note del candidato</p>
                    <p className="mt-1 whitespace-pre-line">{application.notes}</p>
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
          <ReviewActions
            kind="whitelist"
            id={application.id}
            currentStatus={humanStatus(application.status)}
            currentNotes={application.reviewNotes}
            currentScore={application.score}
            maxScore={application.maxScore}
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

          <section className="glass rounded-2xl p-5">
            <h2 className="text-[14px] font-semibold text-white">Account</h2>
            <div className="mt-2 space-y-1.5 text-[11.5px] text-slate-400">
              <p>Registrato: {formatDate(application.user.createdAt, true)}</p>
              <p>Ultimo accesso: {formatDate(application.user.lastLoginAt, true)}</p>
              <p>Verifica: {humanStatus(application.user.verificationStatus)}</p>
              <p className="flex flex-wrap gap-1 pt-1">
                {application.user.roles.map((role) => (
                  <Badge key={role.roleId} tone="neutral">
                    {role.role.name}
                  </Badge>
                ))}
              </p>
            </div>
            <Link
              href={`/admin/utenti/${application.userId}`}
              className="mt-3 inline-flex text-[11.5px] font-medium text-brand-400 hover:text-brand-300"
            >
              Apri scheda utente
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
