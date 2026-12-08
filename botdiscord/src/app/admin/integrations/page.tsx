import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime, relativeTime } from "@/lib/format";
import {
  checkDiscordAction,
  resolveConflictAction,
  retryCommandAction,
  scanConflictsAction,
  syncAssetsAction,
  syncConfigAction,
  syncMembersAction,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage() {
  await requireUser("admin.integrations.manage");

  const [guild, queue, failed, conflicts, roles, discordRoles, channels, categories, counter, welcome, access, logChannels, panelUsers, members, lastCheck] = await Promise.all([
    db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }),
    db.botCommand.groupBy({ by: ["status"], _count: { _all: true } }),
    db.botCommand.findMany({ where: { status: "FAILED" }, orderBy: { createdAt: "desc" }, take: 20 }),
    db.syncConflict.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.managementRole.findMany(),
    db.discordRoleSnapshot.findMany({ select: { roleId: true } }),
    db.discordChannelSnapshot.findMany({ select: { channelId: true } }),
    db.ticketCategory.findMany({ select: { id: true, label: true, parentChannelId: true } }),
    db.memberCounterConfig.findUnique({ where: { id: "main" } }),
    db.welcomeConfig.findUnique({ where: { id: "main" } }),
    db.accessFormConfig.findUnique({ where: { id: "main" } }),
    db.logChannelConfig.findMany(),
    db.panelUser.findMany({ where: { discordId: { not: null } } }),
    db.member.findMany({ select: { discordId: true, panelUserId: true, discordUsername: true } }),
    db.logEntry.findFirst({ where: { module: "integrations", action: { startsWith: "Verifica connessione" } }, orderBy: { createdAt: "desc" } }),
  ]);

  const queued = (status: string): number => queue.find((row) => row.status === status)?._count._all ?? 0;
  const botOnline = Boolean(guild?.lastHeartbeat && Date.now() - guild.lastHeartbeat.getTime() < 3 * 60 * 1000);
  const roleIds = new Set(discordRoles.map((role) => role.roleId));
  const channelIds = new Set(channels.map((channel) => channel.channelId));
  const memberDiscordIds = new Set(members.map((member) => member.discordId));

  const unlinkedRoles = roles.filter((role) => !role.discordRoleId || !roleIds.has(role.discordRoleId));
  const missingChannels = [
    { label: "Contatore membri", id: counter?.channelId },
    { label: "Benvenuto", id: welcome?.channelId },
    { label: "Accesso assistenza", id: access?.channelId },
    ...logChannels.map((entry) => ({ label: `Log ${entry.type}`, id: entry.channelId })),
    ...categories.map((category) => ({ label: `Categoria ticket ${category.label}`, id: category.parentChannelId })),
  ].filter((entry) => entry.id && !channelIds.has(entry.id));
  const unsyncedUsers = panelUsers.filter((user) => user.discordId && !memberDiscordIds.has(user.discordId));
  const membersWithoutDiscord = members.filter((member) => !member.discordId);

  return (
    <>
      <PageHeader title="Integrazioni" description="Connessione Discord, coda operazioni, conflitti e sincronizzazione controllata." />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Bot" value={botOnline ? "Online" : "Offline"} note={guild?.lastHeartbeat ? relativeTime(guild.lastHeartbeat) : "mai connesso"} />
        <Stat label="Coda" value={queued("PENDING")} note={`${queued("RUNNING")} in esecuzione`} />
        <Stat label="Operazioni fallite" value={failed.length} />
        <Stat label="Conflitti aperti" value={conflicts.length} />
      </div>

      <Card title="Azioni di sincronizzazione" description="Le operazioni passano dal bot: nessuna modifica distruttiva automatica.">
        <div className="row">
          <form action={syncAssetsAction}>
            <button type="submit" className="btn primary">
              Sincronizza ruoli
            </button>
          </form>
          <form action={syncAssetsAction}>
            <button type="submit" className="btn">
              Sincronizza canali
            </button>
          </form>
          <form action={syncMembersAction}>
            <button type="submit" className="btn">
              Sincronizza utenti
            </button>
          </form>
          <form action={checkDiscordAction}>
            <button type="submit" className="btn">
              Verifica connessione
            </button>
          </form>
          <form action={syncConfigAction}>
            <button type="submit" className="btn ghost">
              Ricarica configurazione
            </button>
          </form>
          <form action={scanConflictsAction}>
            <button type="submit" className="btn ghost">
              Scansiona conflitti
            </button>
          </form>
        </div>
        <div className="kv" style={{ marginTop: 12 }}>
          <div>Server</div>
          <div>{guild?.name ?? "non sincronizzato"} · <span className="mono-cell">{process.env.DISCORD_GUILD_ID ?? "—"}</span></div>
          <div>Database</div>
          <div>
            <Badge tone="ok">Operativo</Badge> PostgreSQL · {members.length} profili
          </div>
          <div>Ultima sincronizzazione</div>
          <div>{guild?.updatedAt ? formatDateTime(guild.updatedAt) : "—"}</div>
          <div>Ultima verifica connessione</div>
          <div>
            {lastCheck ? `${formatDateTime(lastCheck.createdAt)} · ${lastCheck.outcome}` : "mai eseguita"}
          </div>
          <div>Latenza bot</div>
          <div>{guild?.latencyMs ?? 0} ms</div>
        </div>
      </Card>

      <div className="grid cols-2">
        <Card title="Ruoli non collegati" description="Ruoli gestionali senza ruolo Discord valido." tight>
          {unlinkedRoles.length === 0 ? (
            <Empty>Tutti i ruoli sono collegati.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Ruolo</th>
                    <th>Role ID</th>
                    <th>Problema</th>
                  </tr>
                </thead>
                <tbody>
                  {unlinkedRoles.map((role) => (
                    <tr key={role.id}>
                      <td>{role.name}</td>
                      <td className="mono-cell small">{role.discordRoleId ?? "—"}</td>
                      <td className="small muted">{role.discordRoleId ? "non trovato nel server" : "non collegato"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Canali non trovati" description="Canali configurati non presenti nello snapshot." tight>
          {missingChannels.length === 0 ? (
            <Empty>Tutti i canali configurati esistono.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Funzione</th>
                    <th>Channel ID</th>
                  </tr>
                </thead>
                <tbody>
                  {missingChannels.map((channel) => (
                    <tr key={`${channel.label}-${channel.id}`}>
                      <td>{channel.label}</td>
                      <td className="mono-cell small">{channel.id}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="grid cols-2">
        <Card title="Utenti non sincronizzati" description="Account del pannello senza profilo centrale." tight>
          {unsyncedUsers.length === 0 && membersWithoutDiscord.length === 0 ? (
            <Empty>Nessuna anomalia utenti.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Utente</th>
                    <th>Problema</th>
                  </tr>
                </thead>
                <tbody>
                  {unsyncedUsers.map((panelUser) => (
                    <tr key={panelUser.id}>
                      <td className="small">{panelUser.email}</td>
                      <td className="small muted">profilo centrale mancante per Discord {panelUser.discordId}</td>
                    </tr>
                  ))}
                  {membersWithoutDiscord.map((member) => (
                    <tr key={member.discordUsername ?? "sconosciuto"}>
                      <td className="small">{member.discordUsername ?? "—"}</td>
                      <td className="small muted">profilo senza Discord ID</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Operazioni fallite" description="Riprova solo dopo aver verificato la causa." tight>
          {failed.length === 0 ? (
            <Empty>Nessuna operazione fallita.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Comando</th>
                    <th>Errore</th>
                    <th>Data</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {failed.map((command) => (
                    <tr key={command.id}>
                      <td className="mono-cell small">{command.type}</td>
                      <td className="small muted">{(command.error ?? "").slice(0, 120)}</td>
                      <td className="num">{formatDateTime(command.createdAt)}</td>
                      <td>
                        <form action={retryCommandAction}>
                          <input type="hidden" name="id" value={command.id} />
                          <button type="submit" className="btn sm ghost">
                            Riprova
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Conflitti di sincronizzazione" description="Nessuna scelta automatica: decide un amministratore." tight>
        {conflicts.length === 0 ? (
          <Empty>Nessun conflitto aperto.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Entità</th>
                  <th>Dettaglio</th>
                  <th>Valore locale</th>
                  <th>Stato remoto</th>
                  <th>Data</th>
                  <th>Decisione</th>
                </tr>
              </thead>
              <tbody>
                {conflicts.map((conflict) => (
                  <tr key={conflict.id}>
                    <td className="small">{conflict.entity}</td>
                    <td className="small">{conflict.label ?? conflict.entityId}</td>
                    <td className="mono-cell small">{conflict.localValue ?? "—"}</td>
                    <td className="small muted">{conflict.remoteValue ?? "—"}</td>
                    <td className="num">{formatDateTime(conflict.createdAt)}</td>
                    <td>
                      <form action={resolveConflictAction} className="row">
                        <input type="hidden" name="id" value={conflict.id} />
                        <input type="text" name="note" placeholder="Nota" />
                        <select name="resolution" defaultValue="KEEP_LOCAL">
                          <option value="KEEP_LOCAL">Mantieni locale</option>
                          <option value="KEEP_REMOTE">Mantieni Discord</option>
                          <option value="IGNORE">Ignora</option>
                        </select>
                        <button type="submit" className="btn sm">
                          Risolvi
                        </button>
                      </form>
                    </td>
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
