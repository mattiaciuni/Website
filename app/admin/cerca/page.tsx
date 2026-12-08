import Link from "next/link";
import {
  CalendarClock,
  ClipboardList,
  FileText,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Badge, EmptyState, PageHeader } from "@/components/ui/layout";

export const dynamic = "force-dynamic";

export default async function AdminSearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const actor = await requireUser("/admin");
  const params = await searchParams;
  const q = params.q?.trim() ?? "";
  const can = (permission: string) => actor.permissions.includes(permission);

  const active = q.length >= 2;

  const [users, backgrounds, whitelist, applications, appointments] = active
    ? await Promise.all([
        can("users.view")
          ? prisma.user.findMany({
              where: {
                OR: [
                  { username: { contains: q } },
                  { globalName: { contains: q } },
                  { email: { contains: q } },
                  { discordId: { contains: q } },
                  { steamHex: { contains: q } },
                ],
              },
              take: 6,
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
        can("backgrounds.view")
          ? prisma.background.findMany({
              where: {
                OR: [
                  { user: { username: { contains: q } } },
                  { user: { email: { contains: q } } },
                ],
              },
              take: 6,
              orderBy: { updatedAt: "desc" },
              include: { user: { select: { username: true } } },
            })
          : Promise.resolve([]),
        can("whitelist.view")
          ? prisma.whitelistApplication.findMany({
              where: {
                OR: [
                  { applicationNumber: { contains: q } },
                  { icName: { contains: q } },
                  { icSurname: { contains: q } },
                  { discordUsername: { contains: q } },
                  { steamHex: { contains: q } },
                ],
              },
              take: 6,
              orderBy: { createdAt: "desc" },
            })
          : Promise.resolve([]),
        can("applications.view")
          ? prisma.tenderApplication.findMany({
              where: {
                OR: [
                  { applicationNumber: { contains: q } },
                  { icName: { contains: q } },
                  { icSurname: { contains: q } },
                  { discordUsername: { contains: q } },
                  { tender: { name: { contains: q } } },
                ],
              },
              take: 6,
              orderBy: { createdAt: "desc" },
              include: { tender: { select: { name: true } } },
            })
          : Promise.resolve([]),
        can("appointments.view")
          ? prisma.appointment.findMany({
              where: {
                OR: [
                  { reference: { contains: q } },
                  { characterName: { contains: q } },
                  { phone: { contains: q } },
                  { user: { username: { contains: q } } },
                ],
              },
              take: 6,
              orderBy: [{ date: "desc" }, { startTime: "desc" }],
            })
          : Promise.resolve([]),
      ])
    : [[], [], [], [], []];

  const total =
    users.length + backgrounds.length + whitelist.length + applications.length + appointments.length;

  return (
    <div>
      <PageHeader
        eyebrow="Ricerca globale"
        title={q ? `Risultati per “${q}”` : "Ricerca globale"}
        description="Cerca utenti, background, whitelist, candidature e appuntamenti in un'unica schermata."
      />

      {!active ? (
        <EmptyState
          icon={Search}
          title="Inserisci almeno 2 caratteri"
          description="Usa la barra di ricerca in alto: puoi cercare per nome, Discord, Steam Hex, numero pratica o riferimento."
        />
      ) : total === 0 ? (
        <EmptyState
          icon={Search}
          title="Nessun risultato"
          description="Prova con un altro termine di ricerca."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {users.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <Users className="h-4 w-4 text-brand-400" /> Utenti
              </h2>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {users.map((user) => (
                  <li key={user.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-slate-200">
                        {user.globalName || user.username}
                      </p>
                      <p className="truncate text-[10.5px] text-slate-600">
                        @{user.username} · {user.email || user.discordId}
                      </p>
                    </div>
                    <Link href={`/admin/utenti/${user.id}`} className="text-[11px] text-brand-400">
                      Apri
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {whitelist.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-brand-400" /> Whitelist
              </h2>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {whitelist.map((application) => (
                  <li key={application.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-slate-200">
                        {application.icName} {application.icSurname}
                      </p>
                      <p className="text-[10.5px] text-slate-600">{application.applicationNumber}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(application.status)}>{humanStatus(application.status)}</Badge>
                      <Link href={`/admin/whitelist/${application.id}`} className="text-[11px] text-brand-400">
                        Apri
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {applications.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <ClipboardList className="h-4 w-4 text-brand-400" /> Candidature
              </h2>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {applications.map((application) => (
                  <li key={application.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-slate-200">
                        {application.icName} {application.icSurname} · {application.tender.name}
                      </p>
                      <p className="text-[10.5px] text-slate-600">{application.applicationNumber}</p>
                    </div>
                    <Link href={`/admin/candidature/${application.id}`} className="text-[11px] text-brand-400">
                      Apri
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {backgrounds.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <FileText className="h-4 w-4 text-brand-400" /> Background
              </h2>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {backgrounds.map((background) => (
                  <li key={background.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-slate-200">@{background.user.username}</p>
                      <p className="text-[10.5px] text-slate-600">
                        v{background.version} · {formatDate(background.updatedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(background.status)}>{humanStatus(background.status)}</Badge>
                      <Link href={`/admin/background/${background.id}`} className="text-[11px] text-brand-400">
                        Apri
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {appointments.length > 0 && (
            <section className="glass rounded-2xl p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <CalendarClock className="h-4 w-4 text-brand-400" /> Appuntamenti
              </h2>
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {appointments.map((appointment) => (
                  <li key={appointment.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-slate-200">
                        {appointment.characterName} · {appointment.service}
                      </p>
                      <p className="text-[10.5px] text-slate-600">
                        {formatDate(appointment.date)} · {appointment.startTime} ·{" "}
                        {appointment.reference}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(appointment.status)}>
                        {humanStatus(appointment.status)}
                      </Badge>
                      <Link href="/admin/appuntamenti" className="text-[11px] text-brand-400">
                        Apri
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
