import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FileText } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normalizeBackground } from "@/lib/validation";
import { BACKGROUND_SECTIONS } from "@/lib/background-fields";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { ReviewActions } from "@/components/admin/review-actions";
import { AdminNotesPanel } from "@/components/admin/notes-panel";

export const dynamic = "force-dynamic";

export default async function AdminBackgroundDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("backgrounds.view");
  const { id } = await params;

  const background = await prisma.background.findUnique({
    where: { id },
    include: {
      user: {
        include: {
          notes: { orderBy: { createdAt: "desc" }, include: { author: true } },
          roles: { include: { role: true } },
        },
      },
      revisions: { orderBy: { createdAt: "desc" }, take: 20 },
      reviewedBy: { select: { username: true, globalName: true } },
    },
  });

  if (!background) notFound();

  const data = normalizeBackground(JSON.parse(background.data || "{}"));

  return (
    <div>
      <Link
        href="/admin/background"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Torna ai background
      </Link>

      <PageHeader
        eyebrow="Valutazione background"
        title={`Background di @${background.user.username}`}
        description={`Versione ${background.version} · aggiornato ${formatDate(background.updatedAt, true)}`}
        actions={
          <Badge tone={statusTone(background.status)} dot>
            {humanStatus(background.status)}
          </Badge>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          {BACKGROUND_SECTIONS.map((section, index) => (
            <section key={section.key} className="glass rounded-2xl p-5">
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-500/10 text-[11px] font-bold text-brand-300">
                  {index + 1}
                </span>
                <div>
                  <h2 className="text-[14px] font-semibold text-white">{section.title}</h2>
                  <p className="text-[11px] text-slate-500">{section.description}</p>
                </div>
              </div>
              <dl className="mt-4 space-y-3">
                {section.fields.map((field) => {
                  const value = data[section.key][field.key as keyof (typeof data)[typeof section.key]] as
                    | string
                    | undefined;
                  return (
                    <div key={field.key}>
                      <dt className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
                        {field.label}
                      </dt>
                      <dd className="mt-0.5 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-300">
                        {value?.trim() ? value : <span className="text-slate-600">Non compilato</span>}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))}

          {background.revisions.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <FileText className="h-4 w-4 text-brand-400" /> Storico revisioni
              </h2>
              <ul className="mt-3 space-y-2">
                {background.revisions.map((revision) => (
                  <li
                    key={revision.id}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px]"
                  >
                    <p className="font-medium text-slate-300">{revision.note || "Revisione"}</p>
                    <p className="text-[10.5px] text-slate-600">{formatDate(revision.createdAt, true)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {background.reviewNotes && (
            <Alert tone={background.status === "REJECTED" ? "danger" : "info"} title="Ultima nota inviata">
              {background.reviewNotes}
            </Alert>
          )}
        </div>

        <div className="space-y-5">
          <ReviewActions
            kind="background"
            id={background.id}
            currentStatus={humanStatus(background.status)}
            currentNotes={background.reviewNotes}
          />

          <section className="glass rounded-2xl p-5">
            <h2 className="text-[14px] font-semibold text-white">Scheda utente</h2>
            <div className="mt-2 space-y-1.5 text-[11.5px] text-slate-400">
              <p>Discord: @{background.user.username}</p>
              <p>Email: {background.user.email || "—"}</p>
              <p>Steam Hex: <span className="font-mono text-[10.5px]">{background.user.steamHex || "—"}</span></p>
              <p>Verifica: {humanStatus(background.user.verificationStatus)}</p>
              {background.reviewedBy && (
                <p>
                  Ultimo revisore:{" "}
                  {background.reviewedBy.globalName || background.reviewedBy.username}
                </p>
              )}
              <p className="flex flex-wrap gap-1 pt-1">
                {background.user.roles.map((role) => (
                  <Badge key={role.roleId} tone="neutral">
                    {role.role.name}
                  </Badge>
                ))}
              </p>
            </div>
            <Link
              href={`/admin/utenti/${background.userId}`}
              className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] font-medium text-brand-400 hover:text-brand-300"
            >
              Apri scheda utente <ExternalLink className="h-3 w-3" />
            </Link>
          </section>

          <AdminNotesPanel
            userId={background.userId}
            canDelete
            notes={background.user.notes.map((note) => ({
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
