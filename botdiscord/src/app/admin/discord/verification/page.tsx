import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime, relativeTime } from "@/lib/format";
import { manualVerifyAction, resetVerificationAction, saveVerificationConfigAction } from "./actions";

export const dynamic = "force-dynamic";

type VerificationRequirements = { minAccountAgeDays?: number; requireAvatar?: boolean };

export default async function VerificationPage() {
  await requireUser("discord.configuration");

  const [config, roles, unverified, verified, awaiting, whitelisted, logs, counts] = await Promise.all([
    db.verificationConfig.findUnique({ where: { id: "main" } }),
    db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
    db.member.findMany({
      where: { discordId: { not: null }, verificationStatus: "NONE" },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
    db.member.findMany({
      where: { verifiedAt: { not: null } },
      orderBy: { verifiedAt: "desc" },
      take: 15,
    }),
    db.member.count({ where: { verifiedAt: { not: null }, whitelistStatus: { in: ["NONE", "PENDING", "IN_REVIEW", "INTERVIEW", "POSTPONED"] } } }),
    db.member.count({ where: { whitelistStatus: "APPROVED" } }),
    db.logEntry.findMany({ where: { module: "verification" }, orderBy: { createdAt: "desc" }, take: 25 }),
    db.member.groupBy({ by: ["verificationStatus"], _count: { _all: true } }),
  ]);

  const requirements = (config?.requirements as VerificationRequirements | null) ?? {};
  const roleName = (roleId: string | null | undefined): string => {
    if (!roleId) return "non configurato";
    const role = roles.find((entry) => entry.roleId === roleId);
    return role ? `${role.name} · ${roleId}` : `${roleId} (non trovato)`;
  };
  const countOf = (status: string): number => counts.find((row) => row.verificationStatus === status)?._count._all ?? 0;

  return (
    <>
      <PageHeader
        title="Verifica Discord"
        description="Ingresso automatico, verifica, attesa whitelist e ripristino ruoli al rientro."
        actions={
          <Link href="/admin/users?verification=NONE" className="btn sm">
            Utenti non verificati
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Non verificati" value={countOf("NONE")} note={unverified.length > 0 ? "ultimi profili" : undefined} />
        <Stat label="Verificati" value={countOf("VERIFIED")} />
        <Stat label="Attesa whitelist" value={awaiting} />
        <Stat label="Whitelist approvate" value={whitelisted} />
      </div>

      <Card title="Sequenza automatica" description="Stato attuale del flusso configurato.">
        <div className="kv">
          <div>1 · Ingresso</div>
          <div className="small">Assegna UNVERIFIED a chi non ha uno storico verificato</div>
          <div>2 · Verifica</div>
          <div className="small">
            {config?.enabled === false ? "disattivata" : "attiva"} · requisiti: età account{" "}
            {requirements.minAccountAgeDays ? `${requirements.minAccountAgeDays} giorni` : "nessuna"}, avatar{" "}
            {requirements.requireAvatar ? "richiesto" : "non richiesto"}
          </div>
          <div>3 · Ruoli post-verifica</div>
          <div className="small">
            {roleName(config?.verifiedRoleId ?? process.env.VERIFIED_ROLE_ID ?? null)} +{" "}
            {roleName(config?.awaitingWhitelistRoleId ?? process.env.AWAITING_WHITELIST_ROLE_ID ?? null)}
          </div>
          <div>4 · Whitelist approvata</div>
          <div className="small">
            rimozione ATTESA WHITELIST + assegnazione {roleName(config?.whitelistRoleId ?? process.env.WHITELIST_ROLE_ID ?? null)}
          </div>
          <div>5 · Rientro</div>
          <div className="small">
            {config?.restoreOnRejoin === false ? "ripristino disattivato" : "ripristino ruoli salvati, senza UNVERIFIED per i verificati"}
          </div>
        </div>
      </Card>

      <Card title="Configurazione" description="Tutti i ruoli sono configurabili; gli ID non validi vengono rifiutati.">
        <form action={saveVerificationConfigAction} className="form-grid">
          <Field label="UNVERIFIED (ruolo iniziale)">
            <select name="unverifiedRoleId" defaultValue={config?.unverifiedRoleId ?? process.env.UNVERIFIED_ROLE_ID ?? ""}>
              <option value="">— non configurato —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name} · {role.roleId}
                </option>
              ))}
            </select>
          </Field>
          <Field label="VERIFIED">
            <select name="verifiedRoleId" defaultValue={config?.verifiedRoleId ?? process.env.VERIFIED_ROLE_ID ?? ""}>
              <option value="">— non configurato —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name} · {role.roleId}
                </option>
              ))}
            </select>
          </Field>
          <Field label="ATTESA WHITELIST">
            <select
              name="awaitingWhitelistRoleId"
              defaultValue={config?.awaitingWhitelistRoleId ?? process.env.AWAITING_WHITELIST_ROLE_ID ?? ""}
            >
              <option value="">— non configurato —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name} · {role.roleId}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ruolo whitelist (dopo approvazione)">
            <select name="whitelistRoleId" defaultValue={config?.whitelistRoleId ?? process.env.WHITELIST_ROLE_ID ?? ""}>
              <option value="">— non configurato —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name} · {role.roleId}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ruoli iniziali aggiuntivi (ID separati da virgola)" span hint="Non applicati ai profili già verificati.">
            <input type="text" name="initialRoleIds" defaultValue={(config?.initialRoleIds ?? []).join(", ")} />
          </Field>
          <Field label="Età minima account Discord (giorni)">
            <input type="number" name="minAccountAgeDays" min={0} defaultValue={requirements.minAccountAgeDays ?? 0} />
          </Field>
          <label className="check-row">
            <input type="checkbox" name="requireAvatar" defaultChecked={requirements.requireAvatar ?? false} />
            <span>Richiedi immagine profilo</span>
          </label>
          <label className="check-row">
            <input type="checkbox" name="removeUnverifiedOnVerify" defaultChecked={config?.removeUnverifiedOnVerify ?? true} />
            <span>Rimuovi UNVERIFIED alla verifica</span>
          </label>
          <label className="check-row">
            <input type="checkbox" name="restoreOnRejoin" defaultChecked={config?.restoreOnRejoin ?? true} />
            <span>Ripristina ruoli al rientro</span>
          </label>
          <label className="check-row">
            <input type="checkbox" name="enabled" defaultChecked={config?.enabled ?? true} />
            <span>Sistema attivo</span>
          </label>
          <div className="field">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
          </div>
        </form>
      </Card>

      <div className="grid cols-2">
        <Card title="Utenti non verificati" description="Profili senza verifica: ricevono UNVERIFIED all'accesso." tight>
          {unverified.length === 0 ? (
            <Empty>Nessun profilo non verificato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Utente</th>
                    <th>Ingresso</th>
                    <th>Verifica manuale</th>
                  </tr>
                </thead>
                <tbody>
                  {unverified.map((member) => (
                    <tr key={member.id}>
                      <td className="small">{member.discordUsername ?? member.discordId}</td>
                      <td className="num">{relativeTime(member.createdAt)}</td>
                      <td>
                        <form action={manualVerifyAction}>
                          <input type="hidden" name="memberId" value={member.id} />
                          <button type="submit" className="btn sm">
                            Verifica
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

        <Card title="Utenti verificati" description="Verifica registrata con data e ora." tight>
          {verified.length === 0 ? (
            <Empty>Nessun utente verificato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Utente</th>
                    <th>Verificato il</th>
                    <th>Whitelist</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {verified.map((member) => (
                    <tr key={member.id}>
                      <td className="small">{member.discordUsername ?? member.discordId}</td>
                      <td className="num">{member.verifiedAt ? formatDateTime(member.verifiedAt) : "—"}</td>
                      <td>
                        <Badge
                          tone={
                            member.whitelistStatus === "APPROVED"
                              ? "ok"
                              : member.whitelistStatus === "REJECTED"
                                ? "danger"
                                : "warn"
                          }
                        >
                          {member.whitelistStatus}
                        </Badge>
                      </td>
                      <td>
                        <form action={resetVerificationAction}>
                          <input type="hidden" name="memberId" value={member.id} />
                          <button type="submit" className="btn sm ghost">
                            Reimposta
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

      <Card title="Storico verifica" description="Ogni passaggio del flusso è registrato nel log unificato." tight>
        {logs.length === 0 ? (
          <Empty>Nessun evento di verifica registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Operazione</th>
                  <th>Utente</th>
                  <th>Operatore</th>
                  <th>Esito</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{formatDateTime(log.createdAt)}</td>
                    <td className="small">{log.action}</td>
                    <td className="small muted">{log.targetTag ?? log.targetId ?? "—"}</td>
                    <td className="small muted">{log.actorTag ?? "—"}</td>
                    <td>
                      <Badge tone={log.outcome === "ERROR" ? "danger" : "ok"}>{log.outcome}</Badge>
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
