import Link from "next/link";
import {
  AtSign,
  Download,
  Fingerprint,
  KeyRound,
  LogOut,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { cookies } from "next/headers";
import { requireUser, SESSION_COOKIE, hashToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { discordAvatarUrl, formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Avatar, Badge, PageHeader } from "@/components/ui/layout";
import { SessionsManager } from "@/components/dashboard/sessions-manager";
import { logoutAction } from "@/app/actions/auth";

export default async function SettingsPage() {
  const user = await requireUser("/dashboard/impostazioni");
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  const currentHash = token ? hashToken(token) : null;

  const sessions = await prisma.session.findMany({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: "desc" },
  });

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Impostazioni"
        description="Gestisci il tuo account, le sessioni attive e i tuoi dati personali."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Impostazioni" }]}
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
              <UserRound className="h-4 w-4 text-brand-400" /> Account
            </h2>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Avatar src={discordAvatarUrl(user)} name={user.globalName || user.username} size={56} />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-white">
                  {user.globalName || user.username}
                </p>
                <p className="text-[12px] text-slate-500">@{user.username}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone={statusTone(user.verificationStatus)} dot>
                    {humanStatus(user.verificationStatus)}
                  </Badge>
                  {user.roleNames.map((role) => (
                    <Badge key={role} tone="neutral">
                      {role}
                    </Badge>
                  ))}
                </div>
              </div>
              <Link
                href="/dashboard/profilo"
                className="rounded-lg border border-white/10 px-3 py-1.5 text-[12px] font-medium text-slate-300 transition hover:border-brand-500/30 hover:text-white"
              >
                Modifica profilo
              </Link>
            </div>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <Fingerprint className="h-3 w-3" /> Discord ID
                </dt>
                <dd className="mt-1 font-mono text-[12px] text-slate-300">{user.discordId}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <AtSign className="h-3 w-3" /> Email
                </dt>
                <dd className="mt-1 truncate text-[12px] text-slate-300">{user.email || "Non condivisa"}</dd>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <KeyRound className="h-3 w-3" /> Steam Hex
                </dt>
                <dd className="mt-1 truncate font-mono text-[12px] text-slate-300">
                  {user.steamHex || "Non impostato"}
                </dd>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <dt className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider text-slate-500">
                  <ShieldCheck className="h-3 w-3" /> Membro dal
                </dt>
                <dd className="mt-1 text-[12px] text-slate-300">{formatDate(user.createdAt)}</dd>
              </div>
            </dl>

            <Alert tone="info" className="mt-4">
              I dati Discord (username, avatar, email) sono sincronizzati automaticamente a ogni
              accesso e non possono essere modificati manualmente.
            </Alert>
          </section>

          <SessionsManager
            sessions={sessions.map((session) => ({
              id: session.id,
              ip: session.ip,
              userAgent: session.userAgent,
              lastUsedAt: session.lastUsedAt,
              createdAt: session.createdAt,
              current: session.tokenHash === currentHash,
            }))}
          />
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Download className="h-4 w-4 text-brand-400" /> I tuoi dati
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
              Scarica una copia completa dei dati associati al tuo account: profilo, background,
              whitelist, candidature, appuntamenti e notifiche.
            </p>
            <a
              href="/api/account/export"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12.5px] font-medium text-slate-200 transition hover:border-brand-500/30 hover:text-white"
            >
              <Download className="h-4 w-4" /> Esporta i dati (JSON)
            </a>
            <p className="mt-2 text-[10.5px] text-slate-600">
              L&apos;esportazione viene registrata nel registro di sicurezza.
            </p>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <LogOut className="h-4 w-4 text-red-400" /> Disconnetti
            </h2>
            <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
              Termina questa sessione e torna alla pagina di accesso.
            </p>
            <form action={logoutAction} className="mt-3">
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.07] px-3 py-2.5 text-[12.5px] font-medium text-red-300 transition hover:bg-red-500/[0.12]"
              >
                <LogOut className="h-4 w-4" /> Esci dall&apos;account
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
