import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { getVerificationConfig } from "@/server/bot/verification";
import {
  deleteRoleRestoreRuleAction,
  restoreRolesAction,
  revokeRestoredRolesAction,
  saveRoleRestorationSettingsAction,
  saveRoleRestoreRuleAction,
} from "./actions";

export const dynamic = "force-dynamic";

const MODE_LABELS: Record<string, string> = {
  ALWAYS: "Ripristina sempre",
  NEVER: "Non ripristinare mai",
  VERIFIED: "Solo dopo verifica",
  APPROVAL: "Richiede approvazione",
};

export default async function RoleRestorationPage() {
  await requireUser("discord.roles.restore");
  const [config, exited, rules, roles, logs] = await Promise.all([
    getVerificationConfig(),
    db.member.findMany({
      where: { leftAt: { not: null } },
      orderBy: { leftAt: "desc" },
      take: 100,
      include: { whitelists: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.roleRestoreRule.findMany({ orderBy: { roleName: "asc" } }),
    db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
    db.logEntry.findMany({
      where: {
        module: { in: ["verification", "role-restoration"] },
        OR: [{ action: { contains: "ripristin" } }, { action: { contains: "fallit" } }],
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  const reinstated = await db.member.count({ where: { leftAt: null, lastRoleIds: { isEmpty: false } } });

  return (
    <>
      <PageHeader
        title="Ripristino ruoli"
        description="Salvataggio dei ruoli all'uscita e ripristino automatico al rientro, con regole per ruolo e storico verificabile."
        actions={
          <Link href="/admin/discord/verification" className="btn sm">
            Configurazione verifica
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Sistema" value={config.restoreOnRejoin ? "Attivo" : "Disattivato"} />
        <Stat label="Utenti usciti" value={exited.length} />
        <Stat label="Profili con ruoli salvati" value={reinstated} />
        <Stat label="Regole configurate" value={rules.length} />
      </div>

      <Card title="Configurazione" description="Il ripristino usa solo Discord ID e ruoli validi ancora presenti nel server.">
        <form action={saveRoleRestorationSettingsAction} className="form-grid">
          <Field label="Ripristino automatico">
            <label className="row" style={{ gap: 8 }}>
              <input type="checkbox" name="restoreOnRejoin" defaultChecked={config.restoreOnRejoin} /> Attivo al rientro
            </label>
          </Field>
          <Field label="Ruoli sempre esclusi" hint="ID separati da virgola. Non vengono mai ripristinati." span>
            <input type="text" name="excludedRoleIds" defaultValue={config.restoreExcludedRoleIds.join(", ")} />
          </Field>
          <div className="field">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
          </div>
        </form>
      </Card>

      <Card title="Regole per ruolo" description="Predefinito: ripristina sempre. Le regole hanno precedenza sulle esclusioni globali.">
        <form action={saveRoleRestoreRuleAction} className="form-grid" style={{ marginBottom: 14 }}>
          <Field label="Ruolo Discord">
            <select name="roleId" defaultValue="" required>
              <option value="">— seleziona —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Modalità">
            <select name="mode" defaultValue="ALWAYS">
              {Object.entries(MODE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <div className="field" style={{ alignSelf: "end" }}>
            <button type="submit" className="btn">
              Salva regola
            </button>
          </div>
        </form>

        {rules.length === 0 ? (
          <Empty>Nessuna regola specifica: vale il comportamento predefinito.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Ruolo</th>
                  <th>Role ID</th>
                  <th>Modalità</th>
                  <th>Aggiornata</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td>{rule.roleName}</td>
                    <td className="mono-cell small">{rule.roleId}</td>
                    <td>
                      <Badge tone={rule.mode === "NEVER" ? "danger" : rule.mode === "APPROVAL" ? "warn" : "ok"}>
                        {MODE_LABELS[rule.mode] ?? rule.mode}
                      </Badge>
                    </td>
                    <td className="num">{formatDateTime(rule.updatedAt)}</td>
                    <td>
                      <form action={deleteRoleRestoreRuleAction}>
                        <input type="hidden" name="id" value={rule.id} />
                        <button type="submit" className="btn sm ghost">
                          Rimuovi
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

      <Card title="Utenti usciti" description="Ruoli salvati prima dell'uscita. Il ripristino manuale applica le stesse regole." tight>
        {exited.length === 0 ? (
          <Empty>Nessun utente uscito registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Cittadino</th>
                  <th>Discord ID</th>
                  <th>Uscita</th>
                  <th>Ruoli salvati</th>
                  <th>Whitelist</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {exited.map((member) => (
                  <tr key={member.id}>
                    <td>{member.discordUsername ?? member.id}</td>
                    <td className="mono-cell small">{member.discordId ?? "—"}</td>
                    <td className="num">{formatDateTime(member.leftAt)}</td>
                    <td className="small">{member.lastRoleIds.length}</td>
                    <td className="small">{member.whitelistStatus}</td>
                    <td>
                      {member.discordId ? (
                        <details>
                          <summary className="btn sm ghost" style={{ cursor: "pointer" }}>
                            Gestisci
                          </summary>
                          <div style={{ marginTop: 8 }}>
                            <form action={restoreRolesAction}>
                              <input type="hidden" name="discordId" value={member.discordId} />
                              <button type="submit" className="btn sm">
                                Ripristina ora
                              </button>
                            </form>
                            <form action={revokeRestoredRolesAction} style={{ marginTop: 8 }}>
                              <input type="hidden" name="discordId" value={member.discordId} />
                              <div className="small muted">Ruoli salvati (per annullare un ripristino):</div>
                              <div style={{ maxHeight: 140, overflow: "auto", margin: "6px 0" }}>
                                {member.lastRoleIds.map((roleId) => (
                                  <label key={roleId} className="row small" style={{ gap: 6 }}>
                                    <input type="checkbox" name="roleIds" value={roleId} /> {roleId}
                                  </label>
                                ))}
                              </div>
                              <button type="submit" className="btn sm ghost">
                                Revoca selezionati
                              </button>
                            </form>
                          </div>
                        </details>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Storico ripristini" tight>
        {logs.length === 0 ? (
          <Empty>Nessun ripristino registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Utente</th>
                  <th>Azione</th>
                  <th>Dettaglio</th>
                  <th>Eseguito da</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{formatDateTime(log.createdAt)}</td>
                    <td className="small mono-cell">{log.targetId ?? "—"}</td>
                    <td className="small">{log.action}</td>
                    <td className="small">{log.description}</td>
                    <td className="small muted">{log.actorTag ?? "Sistema"}</td>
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
