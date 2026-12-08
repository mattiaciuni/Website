import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarClock, ClipboardList, FileText, ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { discordAvatarUrl, formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Avatar, Badge, PageHeader } from "@/components/ui/layout";
import { UserAdminControls } from "@/components/admin/user-actions";
import { AdminNotesPanel } from "@/components/admin/notes-panel";

export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePermission("users.view");
  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      profile: true,
      roles: { include: { role: true } },
      notes: { orderBy: { createdAt: "desc" }, include: { author: true } },
      backgrounds: { orderBy: { updatedAt: "desc" }, take: 3 },
      whitelistApplications: { orderBy: { updatedAt: "desc" }, take: 3 },
      tenderApplications: {
        orderBy: { updatedAt: "desc" },
        take: 5,
        include: { tender: { select: { name: true, slug: true } } },
      },
      appointments: { orderBy: { date: "desc" }, take: 5 },
      regulationAcceptances: {
        orderBy: { acceptedAt: "desc" },
        include: { regulation: { select: { version: true } } },
        take: 3,
      },
      sessions: { orderBy: { lastUsedAt: "desc" }, take: 5 },
    },
  });

  if (!user) notFound();

  const allRoles = await prisma.role.findMany({ orderBy: { name: "asc" } });

  return (
    <div>
      <Link
        href="/admin/utenti"
        className="mb-4 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Torna agli utenti
      </Link>

      <PageHeader
        eyebrow="Scheda utente"
        title={user.globalName || user.username}
        description={`@${user.username} · Discord ID ${user.discordId}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={statusTone(user.verificationStatus)} dot>
              {humanStatus(user.verificationStatus)}
            </Badge>
            {user.isSuspended && <Badge tone="danger">sospeso</Badge>}
          </div>
        }
      />

      {user.isSuspended && user.suspensionReason && (
        <Alert tone="danger" title="Account sospeso" className="mb-5">
          {user.suspensionReason}
        </Alert>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <div className="flex flex-wrap items-center gap-4">
              <Avatar src={discordAvatarUrl(user)} name={user.globalName || user.username} size={56} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-white">{user.globalName || user.username}</p>
                <p className="text-[11.5px] text-slate-500">{user.email || "Email non condivisa"}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {user.roles.map((role) => (
                    <Badge key={role.roleId} tone="neutral">
                      {role.role.name}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                { label: "Registrato", value: formatDate(user.firstLoginAt, true) },
                { label: "Ultimo accesso", value: formatDate(user.lastLoginAt, true) },
                { label: "Steam Hex", value: user.steamHex || "—" },
                { label: "Steam ID", value: user.steamId || "—" },
                { label: "Telefono", value: user.phone || user.profile?.phone || "—" },
                { label: "Verificato il", value: user.verifiedAt ? formatDate(user.verifiedAt, true) : "—" },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</dt>
                  <dd className="mt-0.5 break-all font-mono text-[11.5px] text-slate-300">{item.value}</dd>
                </div>
              ))}
            </dl>

            {user.verificationMessage && (
              <p className="mt-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px] text-slate-400">
                <span className="font-medium text-slate-300">Messaggio verifica: </span>
                {user.verificationMessage}
              </p>
            )}
          </section>

          <div className="grid gap-3 sm:grid-cols-2">
            <section className="glass rounded-2xl p-4">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <FileText className="h-4 w-4 text-brand-400" /> Background
              </h3>
              {user.backgrounds.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-slate-500">Nessun background.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {user.backgrounds.map((background) => (
                    <li key={background.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <Link href={`/admin/background/${background.id}`} className="text-brand-400 hover:text-brand-300">
                        v{background.version} · {formatDate(background.updatedAt)}
                      </Link>
                      <Badge tone={statusTone(background.status)}>{humanStatus(background.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="glass rounded-2xl p-4">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-brand-400" /> Whitelist
              </h3>
              {user.whitelistApplications.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-slate-500">Nessuna whitelist.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {user.whitelistApplications.map((application) => (
                    <li key={application.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <Link href={`/admin/whitelist/${application.id}`} className="text-brand-400 hover:text-brand-300">
                        {application.applicationNumber}
                      </Link>
                      <Badge tone={statusTone(application.status)}>{humanStatus(application.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="glass rounded-2xl p-4">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <ClipboardList className="h-4 w-4 text-brand-400" /> Candidature
              </h3>
              {user.tenderApplications.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-slate-500">Nessuna candidatura.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {user.tenderApplications.map((application) => (
                    <li key={application.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <Link href={`/admin/candidature/${application.id}`} className="truncate text-brand-400 hover:text-brand-300">
                        {application.tender.name}
                      </Link>
                      <Badge tone={statusTone(application.status)}>{humanStatus(application.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="glass rounded-2xl p-4">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <CalendarClock className="h-4 w-4 text-brand-400" /> Appuntamenti
              </h3>
              {user.appointments.length === 0 ? (
                <p className="mt-2 text-[11.5px] text-slate-500">Nessun appuntamento.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {user.appointments.map((appointment) => (
                    <li key={appointment.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="truncate text-slate-300">
                        {formatDate(appointment.date)} · {appointment.startTime}
                      </span>
                      <Badge tone={statusTone(appointment.status)}>{humanStatus(appointment.status)}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="glass rounded-2xl p-5">
            <h3 className="text-[13.5px] font-semibold text-white">Sessioni recenti</h3>
            {user.sessions.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-slate-500">Nessuna sessione attiva.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {user.sessions.map((session) => (
                  <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="max-w-[70%] truncate text-slate-400">{session.userAgent || "Dispositivo sconosciuto"}</span>
                    <span className="text-slate-600">{formatDate(session.lastUsedAt, true)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <AdminNotesPanel
            userId={user.id}
            canDelete
            notes={user.notes.map((note) => ({
              id: note.id,
              body: note.content,
              createdAt: formatDate(note.createdAt, true),
              authorName: note.author.globalName || note.author.username,
            }))}
          />
        </div>

        <div className="space-y-5">
          <UserAdminControls
            userId={user.id}
            isSuspended={user.isSuspended}
            suspensionReason={user.suspensionReason}
            verificationStatus={user.verificationStatus}
            roles={allRoles.map((role) => ({ id: role.id, name: role.name, key: role.key }))}
            assignedRoleIds={user.roles.map((role) => role.roleId)}
          />

          <section className="glass rounded-2xl p-5">
            <h3 className="text-[13px] font-semibold text-white">Accettazioni regolamento</h3>
            {user.regulationAcceptances.length === 0 ? (
              <p className="mt-2 text-[11.5px] text-slate-500">Nessuna accettazione registrata.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {user.regulationAcceptances.map((acceptance) => (
                  <li key={acceptance.id} className="flex items-center justify-between text-[11.5px]">
                    <span className="text-slate-300">v{acceptance.regulation.version}</span>
                    <span className="text-slate-600">{formatDate(acceptance.acceptedAt, true)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
