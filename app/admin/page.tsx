import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  ShieldCheck,
  TriangleAlert,
  Users,
  Webhook,
} from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { config, discordBotConfigured, discordOAuthConfigured } from "@/lib/config";
import { formatDate, humanStatus, statusTone, timeAgo } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ errore?: string }>;
}) {
  const params = await searchParams;
  const user = await requirePermission("dashboard.view");

  const [
    totalUsers,
    verifiedUsers,
    pendingWhitelist,
    pendingApplications,
    pendingBackgrounds,
    pendingAppointments,
    approvedWhitelist,
    recentWhitelist,
    recentApplications,
    recentAppointments,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { verificationStatus: "VERIFIED" } }),
    prisma.whitelistApplication.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.tenderApplication.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.background.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.appointment.count({ where: { status: "PENDING" } }),
    prisma.whitelistApplication.count({ where: { status: "APPROVED" } }),
    prisma.whitelistApplication.findMany({
      where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } },
      orderBy: { submittedAt: "asc" },
      take: 5,
      select: {
        id: true,
        applicationNumber: true,
        icName: true,
        icSurname: true,
        discordUsername: true,
        status: true,
        submittedAt: true,
      },
    }),
    prisma.tenderApplication.findMany({
      where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } },
      orderBy: { submittedAt: "asc" },
      take: 5,
      select: {
        id: true,
        applicationNumber: true,
        icName: true,
        icSurname: true,
        discordUsername: true,
        status: true,
        submittedAt: true,
        tender: { select: { name: true, category: true } },
      },
    }),
    prisma.appointment.findMany({
      where: { status: "PENDING" },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 5,
      select: {
        id: true,
        reference: true,
        service: true,
        category: true,
        characterName: true,
        date: true,
        startTime: true,
        status: true,
      },
    }),
  ]);

  const stats = [
    {
      label: "Utenti registrati",
      value: totalUsers,
      hint: `${verifiedUsers} verificati`,
      icon: Users,
      href: "/admin/utenti",
      tone: "brand",
    },
    {
      label: "Whitelist da valutare",
      value: pendingWhitelist,
      hint: `${approvedWhitelist} approvate totali`,
      icon: ShieldCheck,
      href: "/admin/whitelist",
      tone: "warning",
    },
    {
      label: "Candidature aperte",
      value: pendingApplications,
      hint: "In attesa di risposta",
      icon: ClipboardList,
      href: "/admin/candidature",
      tone: "brand",
    },
    {
      label: "Appuntamenti in attesa",
      value: pendingAppointments,
      hint: "Da confermare",
      icon: CalendarClock,
      href: "/admin/appuntamenti",
      tone: "warning",
    },
  ] as const;

  const integrations = [
    { label: "Discord OAuth2", ok: discordOAuthConfigured, icon: CheckCircle2 },
    { label: "Bot Discord", ok: discordBotConfigured, icon: Bot },
    {
      label: "Webhook staff",
      ok: Object.values(config.webhooks).some(Boolean),
      icon: Webhook,
    },
    {
      label: "Ruoli Founder",
      ok: config.discord.founderIds.length > 0,
      icon: ShieldCheck,
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Pannello amministrativo"
        title={`Bentornato, ${user.globalName || user.username}`}
        description="Panoramica operativa della community: richieste, candidature e appuntamenti in attesa."
        actions={
          <Link href="/admin/whitelist" className={buttonClass({ size: "sm" })}>
            Gestisci richieste <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        }
      />

      {params.errore === "permessi" && (
        <Alert tone="danger" className="mb-5">
          Non hai i permessi necessari per accedere a quella sezione.
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="glass group rounded-2xl p-4 transition hover:border-brand-500/25"
          >
            <div className="flex items-start justify-between">
              <span
                className={
                  stat.tone === "warning"
                    ? "grid h-9 w-9 place-items-center rounded-xl bg-amber-500/10 text-amber-300"
                    : "grid h-9 w-9 place-items-center rounded-xl bg-brand-500/10 text-brand-300"
                }
              >
                <stat.icon className="h-4 w-4" />
              </span>
              <ArrowRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-brand-400" />
            </div>
            <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{stat.value}</p>
            <p className="text-[12px] font-medium text-slate-300">{stat.label}</p>
            <p className="mt-0.5 text-[10.5px] text-slate-600">{stat.hint}</p>
          </Link>
        ))}
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-brand-400" /> Whitelist in attesa
              </h2>
              <Link href="/admin/whitelist" className="text-[11.5px] font-medium text-brand-400 hover:text-brand-300">
                Vedi tutte
              </Link>
            </div>
            {recentWhitelist.length === 0 ? (
              <p className="mt-3 text-[12.5px] text-slate-500">Nessuna whitelist in attesa. Ottimo lavoro!</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {recentWhitelist.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-slate-200">
                        {item.icName} {item.icSurname}{" "}
                        <span className="text-slate-500">· @{item.discordUsername}</span>
                      </p>
                      <p className="text-[10.5px] text-slate-600">
                        <span className="font-mono">{item.applicationNumber}</span> ·{" "}
                        {item.submittedAt ? timeAgo(item.submittedAt) : "bozza"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(item.status)}>{humanStatus(item.status)}</Badge>
                      <Link
                        href={`/admin/whitelist/${item.id}`}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-brand-500/30 hover:text-white"
                      >
                        Apri
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="glass rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
                <ClipboardList className="h-4 w-4 text-brand-400" /> Candidature in attesa
              </h2>
              <Link href="/admin/candidature" className="text-[11.5px] font-medium text-brand-400 hover:text-brand-300">
                Vedi tutte
              </Link>
            </div>
            {recentApplications.length === 0 ? (
              <p className="mt-3 text-[12.5px] text-slate-500">Nessuna candidatura in attesa.</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/[0.05]">
                {recentApplications.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] font-medium text-slate-200">
                        {item.icName} {item.icSurname}{" "}
                        <span className="text-slate-500">· {item.tender.name}</span>
                      </p>
                      <p className="text-[10.5px] text-slate-600">
                        <span className="font-mono">{item.applicationNumber}</span> ·{" "}
                        {item.submittedAt ? timeAgo(item.submittedAt) : "bozza"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={statusTone(item.status)}>{humanStatus(item.status)}</Badge>
                      <Link
                        href={`/admin/candidature/${item.id}`}
                        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 hover:border-brand-500/30 hover:text-white"
                      >
                        Apri
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Clock className="h-4 w-4 text-brand-400" /> Prossimi appuntamenti
            </h2>
            {recentAppointments.length === 0 ? (
              <p className="mt-3 text-[12px] text-slate-500">Nessun appuntamento in attesa.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {recentAppointments.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11.5px] font-medium text-slate-200">
                        {item.characterName}
                      </span>
                      <Badge tone="warning">{item.service}</Badge>
                    </div>
                    <p className="mt-0.5 text-[10.5px] text-slate-500">
                      {formatDate(item.date)} · {item.startTime} · {item.category}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href="/admin/appuntamenti"
              className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11.5px] font-medium text-slate-300 hover:border-brand-500/30 hover:text-white"
            >
              Gestisci appuntamenti <ArrowRight className="h-3 w-3" />
            </Link>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Webhook className="h-4 w-4 text-brand-400" /> Integrazioni
            </h2>
            <ul className="mt-3 space-y-2">
              {integrations.map((item) => (
                <li key={item.label} className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-2 text-slate-400">
                    <item.icon className="h-3.5 w-3.5" /> {item.label}
                  </span>
                  {item.ok ? (
                    <Badge tone="success">attiva</Badge>
                  ) : (
                    <Badge tone="warning">
                      <TriangleAlert className="mr-1 h-2.5 w-2.5" /> da configurare
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[10.5px] leading-relaxed text-slate-600">
              Le credenziali si configurano nel file <code className="text-slate-400">.env</code>.
              Vedi la guida nel README.
            </p>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <FileText className="h-4 w-4 text-brand-400" /> Background in attesa
            </h2>
            <p className="mt-2 text-[12px] text-slate-400">
              {pendingBackgrounds} background in attesa di valutazione.
            </p>
            <Link
              href="/admin/background"
              className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11.5px] font-medium text-slate-300 hover:border-brand-500/30 hover:text-white"
            >
              Valuta background <ArrowRight className="h-3 w-3" />
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
