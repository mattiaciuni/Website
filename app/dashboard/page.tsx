import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  Fingerprint,
  ShieldCheck,
  Sparkles,
  UserRound,
  XCircle,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus, statusTone, timeAgo, todayISO } from "@/lib/utils";
import { verifyNowAction } from "@/app/actions/verification";
import { Alert, Badge, EmptyState, PageHeader, ProgressBar, StatCard } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { buttonClass } from "@/components/ui/button";

const VERIFY_MESSAGES: Record<string, { tone: "success" | "danger" | "warning" | "info"; text: string }> = {
  ok: { tone: "success", text: "Verifica completata. Il tuo account è ora verificato." },
  attesa: { tone: "warning", text: "Hai richiesto la verifica troppo spesso. Attendi un minuto." },
  failed: { tone: "danger", text: "Verifica non riuscita. Controlla i requisiti e riprova." },
  unauthorized: { tone: "danger", text: "Non risulti nel server Discord ufficiale. Entra e riprova." },
  pending: { tone: "info", text: "Verifica in corso. Riprova tra poco." },
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ verifica?: string; errore?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser();
  const today = todayISO();

  const [background, whitelist, applications, appointments, notifications, unreadCount, regulation, acceptance, tendersOpen] =
    await Promise.all([
      prisma.background.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } }),
      prisma.whitelistApplication.findFirst({ where: { userId: user.id }, orderBy: { updatedAt: "desc" } }),
      prisma.tenderApplication.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: "desc" },
        take: 4,
        include: { tender: { select: { name: true, slug: true } } },
      }),
      prisma.appointment.findMany({
        where: { userId: user.id, date: { gte: today }, status: { in: ["PENDING", "CONFIRMED"] } },
        orderBy: [{ date: "asc" }, { startTime: "asc" }],
        take: 3,
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 4,
      }),
      prisma.notification.count({ where: { userId: user.id, readAt: null } }),
      prisma.regulation.findFirst({
        where: { isPublished: true },
        orderBy: { publishedAt: "desc" },
        select: { id: true, version: true },
      }),
      prisma.regulationAcceptance.findFirst({
        where: { userId: user.id },
        orderBy: { acceptedAt: "desc" },
      }),
      prisma.tender.count({ where: { isActive: true, status: "OPEN" } }),
    ]);

  const verified = user.verificationStatus === "VERIFIED";
  const backgroundOk = background && ["SUBMITTED", "IN_REVIEW", "APPROVED"].includes(background.status);
  const whitelistSubmitted = whitelist && whitelist.status !== "DRAFT";

  const checklist = [
    { label: "Accesso con Discord", done: true, href: "/dashboard/profilo" },
    { label: "Verifica Discord", done: verified, href: "/dashboard" },
    { label: "Steam Hex inserito", done: Boolean(user.steamHex), href: "/dashboard/profilo" },
    {
      label: "Background inviato",
      done: Boolean(backgroundOk),
      href: "/dashboard/background",
    },
    {
      label: "Regolamento accettato",
      done: Boolean(acceptance && regulation && acceptance.version === regulation.version),
      href: "/regolamento",
    },
    {
      label: "Whitelist inviata",
      done: Boolean(whitelistSubmitted),
      href: "/dashboard/whitelist",
    },
  ];
  const completed = checklist.filter((c) => c.done).length;
  const percent = Math.round((completed / checklist.length) * 100);

  const verifyMessage = params.verifica ? VERIFY_MESSAGES[params.verifica] : null;

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title={`Ciao, ${user.globalName?.split(" ")[0] || user.username}`}
        description="Gestisci il tuo profilo, la whitelist e tutte le richieste inviate a Riverside RP."
        actions={
          <>
            <Link href="/bandi" className={buttonClass({ variant: "secondary", size: "sm" })}>
              Scopri i bandi
            </Link>
            {user.verificationStatus !== "VERIFIED" && (
              <form action={verifyNowAction}>
                <Button type="submit" size="sm">
                  <BadgeCheck className="h-4 w-4" /> Verifica ora
                </Button>
              </form>
            )}
          </>
        }
      />

      {verifyMessage && (
        <Alert tone={verifyMessage.tone} className="mb-5">
          {verifyMessage.text}
        </Alert>
      )}
      {params.errore && (
        <Alert tone="danger" className="mb-5">
          {params.errore === "permessi" ? "Non hai i permessi per questa operazione." : params.errore}
        </Alert>
      )}

      {!verified && (
        <div className="mb-6 overflow-hidden rounded-2xl border border-amber-500/20 bg-amber-500/[0.05]">
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-3.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-500/25 bg-amber-500/10 text-amber-300">
                <BadgeCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[14px] font-semibold text-white">
                  {user.verificationStatus === "FAILED"
                    ? "Verifica non riuscita"
                    : user.verificationStatus === "UNAUTHORIZED"
                      ? "Non risulti nel server Discord"
                      : "Completa la verifica Discord"}
                </p>
                <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-slate-400">
                  {user.verificationMessage ||
                    "La verifica controlla automaticamente la tua presenza e i ruoli nel server Discord ufficiale. È necessaria per richiedere la whitelist."}
                </p>
              </div>
            </div>
            <form action={verifyNowAction} className="shrink-0">
              <Button type="submit" variant="secondary">
                Riprova verifica
              </Button>
            </form>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Stato verifica"
          value={
            <span className="flex items-center gap-2 text-[20px]">
              {humanStatus(user.verificationStatus)}
              {verified ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <XCircle className="h-4 w-4 text-amber-400" />
              )}
            </span>
          }
          hint={`Discord ID ${user.discordId}`}
          icon={BadgeCheck}
          tone={verified ? "success" : "warning"}
        />
        <StatCard
          label="Background"
          value={background ? humanStatus(background.status) : "Da iniziare"}
          hint={background ? `Versione ${background.version}` : "Compila la storia del personaggio"}
          icon={FileText}
          tone={background?.status === "APPROVED" ? "success" : "brand"}
        />
        <StatCard
          label="Whitelist"
          value={whitelist ? humanStatus(whitelist.status) : "Non inviata"}
          hint={whitelist ? whitelist.applicationNumber : "Completa i prerequisiti"}
          icon={ShieldCheck}
          tone={whitelist ? statusTone(whitelist.status) : "neutral"}
        />
        <StatCard
          label="Candidature bandi"
          value={applications.length}
          hint="Candidature recenti"
          icon={ClipboardList}
          tone="info"
        />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[1.25fr_0.75fr]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-white">Percorso di accesso</h2>
                <p className="mt-0.5 text-[12.5px] text-slate-500">
                  {completed} di {checklist.length} passaggi completati
                </p>
              </div>
              <Badge tone={percent === 100 ? "success" : "brand"}>{percent}%</Badge>
            </div>
            <ProgressBar value={percent} className="mt-4" tone={percent === 100 ? "success" : "brand"} />
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {checklist.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="group flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 transition hover:border-white/15 hover:bg-white/[0.04]"
                >
                  <span
                    className={
                      item.done
                        ? "grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-400"
                        : "grid h-5 w-5 place-items-center rounded-full border border-white/15 text-slate-600"
                    }
                  >
                    {item.done ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-600" />}
                  </span>
                  <span className={item.done ? "text-[12.5px] text-slate-300" : "text-[12.5px] text-slate-400"}>
                    {item.label}
                  </span>
                  <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-slate-600 transition group-hover:text-slate-300" />
                </Link>
              ))}
            </div>
          </section>

          <section className="glass rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] p-5">
              <h2 className="text-[15px] font-semibold text-white">Candidature recenti</h2>
              <Link href="/dashboard/candidature" className="text-[12px] font-medium text-brand-400 hover:text-brand-300">
                Vedi tutte
              </Link>
            </div>
            {applications.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={ClipboardList}
                  title="Nessuna candidatura"
                  description="Quando invii una candidatura a un bando, la troverai qui con il suo stato."
                  action={
                    <Link href="/bandi" className={buttonClass({ variant: "secondary", size: "sm" })}>
                      Esplora i bandi
                    </Link>
                  }
                />
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.05]">
                {applications.map((app) => (
                  <li key={app.id}>
                    <Link
                      href={`/dashboard/candidature/${app.tender.slug}`}
                      className="flex items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-white/[0.025]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-200">{app.tender.name}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-slate-600">{app.applicationNumber}</p>
                      </div>
                      <Badge tone={statusTone(app.status)}>{humanStatus(app.status)}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <CalendarClock className="h-4 w-4 text-brand-400" /> Prossimi appuntamenti
              </h2>
              <Link href="/dashboard/appuntamenti" className="text-[11.5px] text-brand-400 hover:text-brand-300">
                Tutti
              </Link>
            </div>
            {appointments.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/10 px-4 py-6 text-center">
                <p className="text-[12.5px] text-slate-400">Nessun appuntamento in programma.</p>
                <Link
                  href="/dashboard/appuntamenti"
                  className="mt-2 inline-flex text-[12px] font-medium text-brand-400 hover:text-brand-300"
                >
                  Prenota EMS o LSPD
                </Link>
              </div>
            ) : (
              <ul className="mt-3 space-y-2">
                {appointments.map((appt) => (
                  <li key={appt.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="brand">{appt.service}</Badge>
                      <Badge tone={statusTone(appt.status)}>{humanStatus(appt.status)}</Badge>
                    </div>
                    <p className="mt-2 text-[12.5px] font-medium text-slate-200">{appt.category}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {formatDate(appt.date)} · {appt.startTime}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
                <Bell className="h-4 w-4 text-brand-400" /> Notifiche
                {unreadCount > 0 && <Badge tone="brand">{unreadCount}</Badge>}
              </h2>
              <Link href="/dashboard/notifiche" className="text-[11.5px] text-brand-400 hover:text-brand-300">
                Tutte
              </Link>
            </div>
            {notifications.length === 0 ? (
              <p className="mt-4 text-[12.5px] text-slate-500">Nessuna notifica ricevuta.</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {notifications.map((n) => (
                  <li key={n.id} className="flex gap-2.5">
                    <span
                      className={
                        n.readAt
                          ? "mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-700"
                          : "mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400"
                      }
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-medium text-slate-200">{n.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{n.body}</p>
                      <p className="mt-0.5 text-[10px] text-slate-600">{timeAgo(n.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-brand-500/20 bg-brand-500/[0.05] p-5">
            <Sparkles className="h-5 w-5 text-brand-300" />
            <p className="mt-3 text-[13px] font-semibold text-white">{tendersOpen} bandi aperti</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
              Nuove opportunità disponibili per attività, fazioni e staff.
            </p>
            <Link href="/bandi" className={buttonClass({ size: "sm", className: "mt-3" })}>
              Esplora <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </section>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { href: "/dashboard/profilo", icon: UserRound, title: "Completa il profilo", text: "Steam Hex, dati e disponibilità" },
          { href: "/dashboard/background", icon: Fingerprint, title: "Scrivi il background", text: "Salvataggio automatico" },
          { href: "/dashboard/whitelist", icon: ShieldCheck, title: "Richiedi la whitelist", text: "Questionario ufficiale" },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="group flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition hover:border-brand-500/30 hover:bg-white/[0.035]"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-brand-300">
              <item.icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-semibold text-white">{item.title}</p>
              <p className="text-[11px] text-slate-500">{item.text}</p>
            </div>
            <ArrowRight className="h-3.5 w-3.5 text-slate-600 transition group-hover:text-brand-300" />
          </Link>
        ))}
      </div>
    </div>
  );
}
