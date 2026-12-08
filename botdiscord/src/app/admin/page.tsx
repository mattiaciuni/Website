import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Notice, PageHeader, Stat } from "@/components/ui";
import { formatDateTime, relativeTime } from "@/lib/format";
import { ticketScope } from "@/server/ticket-access";

export const dynamic = "force-dynamic";

function QuickLink({ href, label, hint }: { href: string; label: string; hint: string }) {
  return (
    <Link href={href} className="quick-link">
      <strong>{label}</strong>
      <span>{hint}</span>
    </Link>
  );
}

export default async function AdminHome({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const user = await requireUser();
  const { denied } = await searchParams;
  const allowed = (permission: string): boolean => hasPermission(user.permissions, permission);
  const canUsers = allowed("site.users.view");
  const canTickets = allowed("discord.tickets.view");
  const canWhitelist = allowed("site.whitelist.view");
  const canServices = allowed("admin.integrations.manage") || allowed("discord.dashboard");
  const canLogs = allowed("admin.logs.view");
  const scope = canTickets ? await ticketScope(user) : null;
  const activeTickets = { status: { not: "CLOSED" as const }, categoryId: scope?.all ? undefined : { in: scope?.categoryIds ?? [] } };

  const [
    members,
    panelUsers,
    openTickets,
    whitelistPending,
    applicationsPending,
    automationsActive,
    queuePending,
    failedCommands,
    conflicts,
    guild,
    recentLogs,
    recentMembers,
    recentTickets,
  ] = await Promise.all([
    canUsers ? db.member.count({ where: { verificationStatus: "VERIFIED" } }) : 0,
    canUsers && allowed("discord.staff") ? db.panelUser.count({ where: { active: true } }) : null,
    canTickets ? db.ticket.count({ where: activeTickets }) : 0,
    canWhitelist ? db.whitelistApplication.count({ where: { status: "PENDING" } }) : 0,
    allowed("site.applications.manage") ? db.application.count({ where: { status: "PENDING" } }) : null,
    canServices ? db.automation.count({ where: { enabled: true } }) : 0,
    canServices ? db.botCommand.count({ where: { status: "PENDING" } }) : 0,
    canServices ? db.botCommand.count({ where: { status: "FAILED" } }) : 0,
    canServices ? db.syncConflict.count({ where: { status: "OPEN" } }) : 0,
    canServices ? db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }) : null,
    canLogs ? db.logEntry.findMany({ orderBy: { createdAt: "desc" }, take: 8 }) : [],
    canUsers ? db.member.findMany({ orderBy: { createdAt: "desc" }, take: 6 }) : [],
    canTickets ? db.ticket.findMany({
      where: activeTickets,
      orderBy: { lastActivityAt: "desc" },
      take: 6,
      include: { category: true },
    }) : [],
  ]);

  const botOnline = Boolean(guild?.lastHeartbeat && Date.now() - guild.lastHeartbeat.getTime() < 3 * 60 * 1000);

  return (
    <>
      <PageHeader
        title="Overview"
        description="Pratiche, attività recente e stato dei servizi."
        actions={
          allowed("admin.integrations.manage") ? (
            <Link href="/admin/integrations" className="btn sm">
              Sincronizzazione
            </Link>
          ) : null
        }
      />

      {denied ? <Notice tone="warn">Permesso insufficiente per la sezione richiesta.</Notice> : null}

      {canUsers || canTickets || canWhitelist || canServices || applicationsPending !== null ? <div className="stats-strip">
        {canUsers ? <Stat label="Utenti verificati" value={members} note={panelUsers === null ? undefined : `${panelUsers} account pannello`} /> : null}
        {canTickets ? <Stat label="Ticket aperti" value={openTickets} /> : null}
        {canWhitelist ? <Stat label="Whitelist in attesa" value={whitelistPending} /> : null}
        {applicationsPending !== null ? <Stat label="Candidature in attesa" value={applicationsPending} /> : null}
        {canServices ? <Stat label="Bot Discord" value={guild?.lastHeartbeat ? botOnline ? "Online" : "Offline" : "—"} note={guild?.lastHeartbeat ? relativeTime(guild.lastHeartbeat) : "Heartbeat assente"} /> : null}
      </div> : null}

      <div className="grid cols-2">
        {canServices ? <Card title="Stato servizi" description="Ultimo stato registrato.">
          <div className="kv">
            <div>Discord bot</div>
            <div>
              <Badge tone={guild?.lastHeartbeat ? botOnline ? "ok" : "danger" : "neutral"}>{guild?.lastHeartbeat ? botOnline ? "Connesso" : "Non connesso" : "Nessun heartbeat"}</Badge>
              {guild?.latencyMs ? <span className="muted small"> · {guild.latencyMs} ms</span> : null}
            </div>
            <div>Database</div>
            <div>
              <Badge tone="ok">Operativo</Badge>
              <span className="muted small"> · PostgreSQL</span>
            </div>
            <div>Coda operazioni</div>
            <div>
              {queuePending} in attesa · {failedCommands} fallite
            </div>
            <div>Automazioni attive</div>
            <div>{automationsActive}</div>
            <div>Conflitti sincronizzazione</div>
            <div>
              {conflicts > 0 ? <Badge tone="warn">{conflicts} da risolvere</Badge> : <Badge tone="ok">Nessuno</Badge>}
            </div>
            <div>Ultimo aggiornamento server</div>
            <div>{guild?.updatedAt ? formatDateTime(guild.updatedAt) : "—"}</div>
          </div>
        </Card> : null}

        <Card title="Accessi rapidi" description="Sezioni disponibili per il tuo profilo.">
          <div className="quick-grid">
            <QuickLink href="/admin/hub" label="Riverside Hub" hint="Le mie pratiche e notifiche" />
            {allowed("site.users.view") ? <QuickLink href="/admin/users" label="Utenti" hint="Profili centrali e ruoli" /> : null}
            {allowed("site.whitelist.view") ? <QuickLink href="/admin/whitelist" label="Whitelist" hint="Richieste e background" /> : null}
            {allowed("discord.tickets.view") ? <QuickLink href="/admin/tickets" label="Ticket" hint="Tutte le categorie" /> : null}
            {allowed("admin.roles.manage") ? <QuickLink href="/admin/roles" label="Ruoli" hint="Ruoli gestionali e permessi" /> : null}
            {allowed("admin.automations.manage") ? <QuickLink href="/admin/automations" label="Automazioni" hint="Regole QUANDO / ALLORA" /> : null}
            {allowed("admin.logs.view") ? <QuickLink href="/admin/logs" label="Log" hint="Archivio unificato" /> : null}
            {allowed("site.appointments.manage") ? <QuickLink href="/admin/roleplay?tab=appointments" label="Appuntamenti" hint="EMS e LSPD" /> : null}
            {allowed("discord.dashboard") ? <QuickLink href="/admin/discord" label="Discord" hint="Bot, contatore, benvenuto" /> : null}
          </div>
        </Card>
      </div>

      <div className="grid cols-2">
        {canLogs ? <Card
          title="Attività recente"
          description="Eventi da sito, Discord e bot nello stesso archivio."
          tight
          actions={allowed("admin.logs.view") ? <Link href="/admin/logs" className="btn sm">Tutti i log</Link> : null}
        >
          {recentLogs.length === 0 ? (
            <Empty>Nessuna attività registrata.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Origine</th>
                    <th>Evento</th>
                    <th>Operatore</th>
                  </tr>
                </thead>
                <tbody>
                  {recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="num">{formatDateTime(log.createdAt)}</td>
                      <td>
                        <Badge tone={log.source === "DISCORD" ? "accent" : log.source === "BOT" ? "warn" : "neutral"}>{log.source}</Badge>
                      </td>
                      <td className="small">{log.action}</td>
                      <td className="small muted">{log.actorTag ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card> : null}

        {canTickets ? <Card title="Ticket aperti" description="Ultime richieste con attività." tight actions={<Link href="/admin/tickets" className="btn sm">Tutti</Link>}>
          {recentTickets.length === 0 ? (
            <Empty>Nessun ticket aperto.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Categoria</th>
                    <th>Utente</th>
                    <th>Stato</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td className="mono-cell"><Link className="link" href={`/admin/tickets?q=${ticket.number}`}>#{String(ticket.number).padStart(4, "0")}</Link></td>
                      <td>{ticket.category.label}</td>
                      <td className="small muted">{ticket.ownerTag}</td>
                      <td>
                        <Badge tone={ticket.status === "OPEN" ? "accent" : "warn"}>{ticket.status}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card> : null}
      </div>

      {canUsers ? <Card title="Nuovi utenti" description="Ultimi profili creati nell'anagrafica centrale." tight>
        {recentMembers.length === 0 ? (
          <Empty>Nessun utente registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Utente Discord</th>
                  <th>Nome IC</th>
                  <th>Whitelist</th>
                  <th>Verifica</th>
                  <th>Registrato</th>
                </tr>
              </thead>
              <tbody>
                {recentMembers.map((member) => (
                  <tr key={member.id}>
                    <td className="mono-cell">{member.discordUsername ?? member.discordId ?? "—"}</td>
                    <td>
                      {[member.icFirstName, member.icLastName].filter(Boolean).join(" ") || "—"}
                    </td>
                    <td>
                      <Badge tone={member.whitelistStatus === "APPROVED" ? "ok" : member.whitelistStatus === "PENDING" ? "warn" : "neutral"}>
                        {member.whitelistStatus}
                      </Badge>
                    </td>
                    <td>
                      <Badge tone={member.verificationStatus === "VERIFIED" ? "ok" : "neutral"}>{member.verificationStatus}</Badge>
                    </td>
                    <td className="num">{formatDateTime(member.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card> : null}
    </>
  );
}
