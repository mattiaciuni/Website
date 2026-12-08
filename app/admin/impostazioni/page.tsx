import {
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  KeyRound,
  Settings,
  Webhook,
} from "lucide-react";
import { requirePermission, hasPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { config, discordBotConfigured, discordOAuthConfigured } from "@/lib/config";
import { formatDate } from "@/lib/utils";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { MaintenanceActions } from "@/components/admin/maintenance-actions";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const actor = await requirePermission("settings.manage");

  const [
    users,
    whitelist,
    applications,
    backgrounds,
    appointments,
    uploads,
    sessions,
    notificationLogs,
    auditLogs,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.whitelistApplication.count(),
    prisma.tenderApplication.count(),
    prisma.background.count(),
    prisma.appointment.count(),
    prisma.upload.count(),
    prisma.session.count(),
    prisma.notificationLog.count(),
    prisma.auditLog.count(),
  ]);

  const integrations = [
    {
      label: "Discord OAuth2",
      ok: discordOAuthConfigured,
      detail: "Login con Discord e lettura ruoli del server.",
      icon: KeyRound,
    },
    {
      label: "Bot Discord",
      ok: discordBotConfigured,
      detail: "Verifica presenza sul server e invio DM.",
      icon: CheckCircle2,
    },
    {
      label: "Webhook staff",
      ok: Object.values(config.webhooks).some(Boolean),
      detail: `${Object.values(config.webhooks).filter(Boolean).length}/5 webhook configurati.`,
      icon: Webhook,
    },
    {
      label: "Ruoli Founder",
      ok: config.discord.founderIds.length > 0,
      detail: `${config.discord.founderIds.length} Discord ID configurati.`,
      icon: Settings,
    },
  ];

  const envVars = [
    { key: "DATABASE_URL", set: Boolean(process.env.DATABASE_URL) },
    { key: "SESSION_SECRET", set: Boolean(config.sessionSecret) },
    { key: "APP_URL", set: Boolean(process.env.APP_URL) },
    { key: "DISCORD_CLIENT_ID", set: Boolean(config.discord.clientId) },
    { key: "DISCORD_CLIENT_SECRET", set: Boolean(config.discord.clientSecret) },
    { key: "DISCORD_BOT_TOKEN", set: Boolean(config.discord.botToken) },
    { key: "DISCORD_GUILD_ID", set: Boolean(config.discord.guildId) },
    { key: "DISCORD_MEMBER_ROLE_ID", set: Boolean(config.discord.memberRoleId) },
    { key: "DISCORD_REQUIRED_ROLE_IDS", set: config.discord.requiredRoleIds.length > 0 },
    { key: "FOUNDER_DISCORD_IDS", set: config.discord.founderIds.length > 0 },
    { key: "DISCORD_INVITE_URL", set: Boolean(config.community.invite) },
  ];

  const stats = [
    { label: "Utenti", value: users },
    { label: "Whitelist", value: whitelist },
    { label: "Candidature", value: applications },
    { label: "Background", value: backgrounds },
    { label: "Appuntamenti", value: appointments },
    { label: "Allegati", value: uploads },
    { label: "Sessioni attive", value: sessions },
    { label: "Log notifiche", value: notificationLogs },
    { label: "Operazioni registrate", value: auditLogs },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Sistema"
        title="Impostazioni"
        description="Stato delle integrazioni, variabili d'ambiente e manutenzione del database. Le credenziali non vengono mai mostrate."
      />

      <Alert tone="info" className="mb-5">
        Le credenziali si configurano nel file <code className="text-slate-200">.env</code>. Dopo una
        modifica riavvia il server. La guida completa è nel file{" "}
        <code className="text-slate-200">README.md</code> del progetto.
      </Alert>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Webhook className="h-4 w-4 text-brand-400" /> Integrazioni
            </h2>
            <ul className="mt-4 space-y-2">
              {integrations.map((item) => (
                <li
                  key={item.label}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
                >
                  <div className="flex items-center gap-2.5">
                    <item.icon
                      className={`h-4 w-4 ${item.ok ? "text-emerald-400" : "text-amber-400"}`}
                    />
                    <div>
                      <p className="text-[12.5px] font-medium text-slate-200">{item.label}</p>
                      <p className="text-[10.5px] text-slate-500">{item.detail}</p>
                    </div>
                  </div>
                  {item.ok ? (
                    <Badge tone="success">configurata</Badge>
                  ) : (
                    <Badge tone="warning">
                      <AlertTriangle className="mr-1 h-2.5 w-2.5" /> da configurare
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <KeyRound className="h-4 w-4 text-brand-400" /> Variabili d&apos;ambiente
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Viene mostrata solo la presenza, mai il valore.
            </p>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {envVars.map((item) => (
                <li
                  key={item.key}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-1.5"
                >
                  <span className="font-mono text-[10.5px] text-slate-400">{item.key}</span>
                  {item.set ? (
                    <Badge tone="success">ok</Badge>
                  ) : (
                    <Badge tone="warning">manca</Badge>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <HardDrive className="h-4 w-4 text-brand-400" /> Configurazione runtime
            </h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                { label: "Ambiente", value: config.isProd ? "produzione" : "sviluppo" },
                { label: "URL applicazione", value: config.appUrl },
                { label: "Cartella allegati", value: config.uploads.dir },
                { label: "Dimensione massima allegato", value: `${config.uploads.maxMb} MB` },
                {
                  label: "Rate limit",
                  value: `${config.rateLimit.max} richieste / ${Math.round(config.rateLimit.windowMs / 1000)} s`,
                },
                {
                  label: "Dev login",
                  value: config.devLoginEnabled ? "abilitato" : "disabilitato",
                },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-slate-500">{item.label}</dt>
                  <dd className="mt-0.5 break-all text-[12px] text-slate-200">{item.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Database className="h-4 w-4 text-brand-400" /> Database
            </h2>
            <ul className="mt-3 space-y-1.5">
              {stats.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between border-b border-white/[0.04] py-1.5 text-[11.5px] last:border-0"
                >
                  <span className="text-slate-400">{item.label}</span>
                  <span className="font-semibold text-slate-200">{item.value}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[10px] text-slate-600">
              Ultimo controllo: {formatDate(new Date(), true)}
            </p>
          </section>

          <MaintenanceActions />

          {hasPermission(actor, "data.export") && (
            <section className="glass rounded-2xl p-5">
              <h2 className="text-[14px] font-semibold text-white">Esportazioni</h2>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Scarica i dati in formato CSV.
              </p>
              <ul className="mt-3 space-y-1.5 text-[11.5px]">
                {[
                  { type: "users", label: "Utenti" },
                  { type: "whitelist", label: "Whitelist" },
                  { type: "applications", label: "Candidature" },
                  { type: "background", label: "Background" },
                  { type: "appointments", label: "Appuntamenti" },
                  { type: "notifications", label: "Log notifiche" },
                  { type: "audit", label: "Registro operazioni" },
                ].map((item) => (
                  <li key={item.type}>
                    <a
                      href={`/api/admin/export?type=${item.type}`}
                      className="text-brand-400 transition hover:text-brand-300"
                    >
                      Esporta {item.label} (CSV)
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
