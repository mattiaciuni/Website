import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { AutoRefresh } from "@/components/auto-refresh";
import { Badge, Card, Empty, Notice, PageHeader, Stat } from "@/components/ui";
import {
  ACCESS_STATUS_LABELS,
  formatDateTime,
  LOG_TYPE_LABELS,
  relativeTime,
  TICKET_STATUS_LABELS,
  truncate,
} from "@/lib/format";

export const dynamic = "force-dynamic";

const ACTIVE_STATUSES = ["OPEN", "IN_PROGRESS", "WAITING_USER", "WAITING_STAFF"] as const;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  await requireUser("discord.dashboard");
  const params = await searchParams;
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [guild, statusGroups, ticketsTotal, liveSessions, recentLogs, staffLogs, systemLogs, accessActive, commands, lastTicketLogs, liveCount, recentAccess] =
    await Promise.all([
      db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }),
      db.ticket.groupBy({ by: ["status"], _count: { _all: true } }),
      db.ticket.count(),
      db.streamSession.findMany({ where: { endedAt: null }, include: { streamer: true }, take: 5 }),
      db.logEntry.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
      db.logEntry.findMany({ where: { type: { in: ["STAFF", "MODERATION"] } }, orderBy: { createdAt: "desc" }, take: 6 }),
      db.logEntry.findMany({ where: { type: "SYSTEM" }, orderBy: { createdAt: "desc" }, take: 5 }),
      db.accessRequest.count({ where: { status: "APPROVED" } }),
      db.botCommand.findMany({ orderBy: { createdAt: "desc" }, take: 5 }),
      db.logEntry.findMany({ where: { type: "TICKET" }, orderBy: { createdAt: "desc" }, take: 6 }),
      db.streamSession.count({ where: { endedAt: null } }),
      db.accessRequest.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
    ]);

  const byStatus = new Map(statusGroups.map((group) => [group.status, group._count._all]));
  const open = byStatus.get("OPEN") ?? 0;
  const inProgress = byStatus.get("IN_PROGRESS") ?? 0;
  const waiting = (byStatus.get("WAITING_USER") ?? 0) + (byStatus.get("WAITING_STAFF") ?? 0);
  const closed = byStatus.get("CLOSED") ?? 0;
  const muted = byStatus.get("RESOLVED") ?? 0;

  const heartbeat = guild?.lastHeartbeat ? guild.lastHeartbeat.getTime() : 0;
  const botOnline = Boolean(guild?.botOnline && Date.now() - heartbeat < 60_000);
  const pendingCommands = commands.filter((command) => command.status === "PENDING" || command.status === "RUNNING").length;
  const failedCommands = commands.filter((command) => command.status === "FAILED").length;

  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader
        title="Dashboard Discord"
        description="Stato del bot, ticket, accessi e operazioni recenti. I dati si aggiornano ogni 15 secondi."
        actions={
          <>
            <Link href="/admin/discord/tickets" className="btn">
              Ticket
            </Link>
            <Link href="/admin/discord/logs" className="btn">
              Log
            </Link>
          </>
        }
      />

      {params.denied ? <Notice tone="danger">Non hai i permessi per accedere a quella sezione.</Notice> : null}

      <Card>
        <div className="row">
          <span className={`dot ${botOnline ? "on" : "off"}`} />
          <strong style={{ fontSize: 13 }}>{botOnline ? "Bot online" : "Bot offline"}</strong>
          <span className="muted small">
            {guild?.name ?? "Server non collegato"} · heartbeat {guild?.lastHeartbeat ? relativeTime(guild.lastHeartbeat) : "mai"}
          </span>
          <span className="spacer" />
          <span className="muted small">
            {guild?.latencyMs ?? 0} ms · avviato {formatDateTime(guild?.startedAt)}
          </span>
        </div>
      </Card>

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Membri" value={guild?.memberCount ?? 0} />
        <Stat label="Ticket aperti" value={open + inProgress + waiting} note={`${open} aperti · ${inProgress} in lavorazione`} />
        <Stat label="Ticket chiusi" value={closed} note={`${ticketsTotal} totali`} />
        <Stat
          label="Streamer live"
          value={liveCount}
          note={liveSessions[0]?.streamer.displayName ?? "nessuna diretta attiva"}
        />
        <Stat label="Accessi assistenza" value={accessActive} note="richieste approvate attive" />
        <Stat label="Coda comandi" value={pendingCommands} note={`${failedCommands} falliti di recente`} />
        <Stat label="Eventi 24h" value={await db.logEntry.count({ where: { createdAt: { gte: since24h } } })} />
        <Stat label="Ticket risolti" value={muted} />
      </div>

      <div className="grid cols-2">
        <Card title="Attività recenti" tight>
          {recentLogs.length === 0 ? (
            <Empty>Nessun evento registrato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Ora</th>
                    <th>Tipo</th>
                    <th>Evento</th>
                  </tr>
                </thead>
                <tbody>
                  {recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="num">{formatDateTime(log.createdAt)}</td>
                      <td>
                        <Badge tone={log.type === "SYSTEM" ? "danger" : log.type === "MODERATION" ? "warn" : "neutral"}>
                          {LOG_TYPE_LABELS[log.type] ?? log.type}
                        </Badge>
                      </td>
                      <td>
                        <div>{log.action}</div>
                        <div className="muted small">{truncate(log.description, 90)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Ultime operazioni staff" tight>
          {staffLogs.length === 0 ? (
            <Empty>Nessuna operazione staff registrata.</Empty>
          ) : (
            <ul className="timeline" style={{ padding: "12px 14px" }}>
              {staffLogs.map((log) => (
                <li key={log.id}>
                  <div>{log.description}</div>
                  <div className="when">
                    {log.module} · {log.actorTag ?? "sistema"} · {formatDateTime(log.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid cols-2">
        <Card title="Ultimi ticket" tight>
          {lastTicketLogs.length === 0 ? (
            <Empty>Nessun ticket aperto finora.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Evento</th>
                    <th>Utente</th>
                    <th>Quando</th>
                  </tr>
                </thead>
                <tbody>
                  {lastTicketLogs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <div>{log.action}</div>
                        <div className="muted small">{truncate(log.description, 70)}</div>
                      </td>
                      <td className="mono-cell">{log.targetTag ?? "—"}</td>
                      <td className="num">{relativeTime(log.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Errori e anomalie" tight>
          {systemLogs.length === 0 ? (
            <Empty>Nessun errore registrato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Evento</th>
                    <th>Quando</th>
                  </tr>
                </thead>
                <tbody>
                  {systemLogs.map((log) => (
                    <tr key={log.id}>
                      <td>
                        <div style={{ color: "#dd9189" }}>{log.action}</div>
                        <div className="muted small">{truncate(log.description, 100)}</div>
                      </td>
                      <td className="num">{relativeTime(log.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="Richieste accesso assistenza"
        description="Ultime compilazioni del modulo di accesso ai canali di assistenza."
        actions={
          <Link href="/admin/discord/access-control" className="btn sm">
            Gestisci
          </Link>
        }
        tight
      >
        {recentAccess.length === 0 ? (
          <Empty>Nessuna richiesta registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Utente</th>
                  <th>IC</th>
                  <th>Tipo</th>
                  <th>Stato</th>
                  <th>Data</th>
                </tr>
              </thead>
              <tbody>
                {recentAccess.map((request) => (
                  <tr key={request.id}>
                    <td className="mono-cell">{request.discordTag}</td>
                    <td>{request.icName}</td>
                    <td className="small muted">{request.assistanceType}</td>
                    <td>
                      <Badge tone={request.status === "APPROVED" ? "ok" : request.status === "REVOKED" ? "danger" : "warn"}>
                        {ACCESS_STATUS_LABELS[request.status]}
                      </Badge>
                    </td>
                    <td className="num">{formatDateTime(request.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Coda comandi bot" description="Operazioni innescate dal pannello ed eseguite dal bot." tight>
        {commands.length === 0 ? (
          <Empty>Nessun comando inviato al bot.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Comando</th>
                  <th>Stato</th>
                  <th>Richiesto</th>
                  <th>Esito</th>
                </tr>
              </thead>
              <tbody>
                {commands.map((command) => (
                  <tr key={command.id}>
                    <td className="mono-cell">{command.type}</td>
                    <td>
                      <Badge
                        tone={
                          command.status === "DONE"
                            ? "ok"
                            : command.status === "FAILED"
                              ? "danger"
                              : "warn"
                        }
                      >
                        {command.status}
                      </Badge>
                    </td>
                    <td className="num">{formatDateTime(command.createdAt)}</td>
                    <td className="small muted">{command.error ?? command.result ?? "in attesa"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
