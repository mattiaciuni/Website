import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, Notice, PageHeader, Stat } from "@/components/ui";
import { questionsToText } from "@/lib/forms";
import { parseQuestions } from "@/lib/discord-types";
import { ACCESS_STATUS_LABELS, formatDateTime } from "@/lib/format";
import {
  deleteRevocationRuleAction,
  ensureAccessRoleAction,
  publishAccessPanelAction,
  restoreAccessAction,
  revokeAccessAction,
  saveAccessConfigAction,
  saveRevocationRuleAction,
} from "./actions";

export const dynamic = "force-dynamic";

function statusTone(status: string): "ok" | "warn" | "danger" | "neutral" {
  if (status === "APPROVED") return "ok";
  if (status === "PENDING") return "warn";
  if (status === "REJECTED" || status === "REVOKED") return "danger";
  return "neutral";
}

export default async function AccessControlPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireUser("discord.access");
  const params = await searchParams;
  const filter = params.status ?? "all";

  const [config, requests, rules, counts] = await Promise.all([
    db.accessFormConfig.findUnique({ where: { id: "main" } }),
    db.accessRequest.findMany({
      where: filter === "all" ? {} : { status: filter as "APPROVED" | "PENDING" | "REJECTED" | "REVOKED" },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.accessRevocationRule.findMany({ orderBy: { createdAt: "desc" } }),
    db.accessRequest.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  if (!config) notFound();

  const countOf = (status: string) => counts.find((entry) => entry.status === status)?._count._all ?? 0;

  return (
    <>
      <PageHeader
        title="Accesso assistenza"
        description="Modulo obbligatorio per ottenere il ruolo che rende visibili i canali di assistenza. Il ruolo viene assegnato solo dal bot."
        actions={
          <a href="/admin/discord/logs?module=access_control" className="btn">
            Log accessi
          </a>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Approvate" value={countOf("APPROVED")} />
        <Stat label="In attesa" value={countOf("PENDING")} />
        <Stat label="Revocate" value={countOf("REVOKED")} />
        <Stat label="Rifiutate" value={countOf("REJECTED")} />
      </div>

      {!config.grantedRoleId ? (
        <Notice tone="warn">
          Nessun ruolo di accesso configurato: il modulo non può assegnare l&apos;accesso finché non imposti l&apos;ID del ruolo.
        </Notice>
      ) : null}

      {!config.grantedRoleId ? (
        <form action={ensureAccessRoleAction} className="row">
          <button type="submit" className="btn primary">
            Crea ruolo ACCESSO ASSISTENZA con il bot
          </button>
          <span className="muted small">Il bot crea il ruolo nel server e salva l&apos;ID nella configurazione.</span>
        </form>
      ) : null}

      <Card title="Pubblica modulo" description="Invia il messaggio con il pulsante di richiesta accesso.">
        <form action={publishAccessPanelAction} className="row">
          <div className="field" style={{ maxWidth: 320 }}>
            <label>ID canale</label>
            <input type="text" name="channelId" defaultValue={config.channelId ?? ""} placeholder="123456789012345678" required />
          </div>
          <button type="submit" className="btn primary" style={{ marginTop: 18 }}>
            Pubblica pannello
          </button>
        </form>
      </Card>

      <Card title="Configurazione modulo" description="Titolo, testo, ruolo assegnato, canali accessibili e domande.">
        <form action={saveAccessConfigAction} className="form-grid">
          <Field label="Titolo embed">
            <input type="text" name="title" defaultValue={config.title} />
          </Field>
          <Field label="Etichetta pulsante">
            <input type="text" name="buttonLabel" defaultValue={config.buttonLabel} />
          </Field>
          <Field label="Testo del messaggio" span>
            <textarea name="body" defaultValue={config.body} rows={4} />
          </Field>
          <Field label="ID canale del messaggio">
            <input type="text" name="channelId" defaultValue={config.channelId ?? ""} />
          </Field>
          <Field label="ID ruolo assegnato" hint="Ruolo che rende visibili i canali di assistenza.">
            <input type="text" name="grantedRoleId" defaultValue={config.grantedRoleId ?? ""} />
          </Field>
          <Field label="Requisiti Discord (ID ruoli richiesti)" hint="Se l'utente non possiede questi ruoli, l'accesso non viene assegnato e l'esito viene registrato nei log.">
            <input type="text" name="requiredRoleIds" defaultValue={config.requiredRoleIds.join(", ")} />
          </Field>
          <Field label="Canali resi visibili (ID separati da virgola)" span>
            <input type="text" name="visibleChannelIds" defaultValue={config.visibleChannelIds.join(", ")} />
          </Field>
          <Field label="Finestra anti-duplicato (ore)" hint="Blocca nuove richieste se esiste un accesso recente.">
            <input type="number" name="duplicateWindowHours" min={1} defaultValue={config.duplicateWindowHours} />
          </Field>
          <div className="field">
            <label>Stato</label>
            <label className="checkbox">
              <input type="checkbox" name="enabled" defaultChecked={config.enabled} /> Modulo attivo
            </label>
          </div>
          <Field
            label="Domande del modulo"
            hint="Una per riga: chiave | Etichetta | short/long | obbligatorio | lunghezza max. Le prime 5 appaiono nel primo passaggio."
            span
          >
            <textarea
              name="questions"
              rows={9}
              className="mono"
              defaultValue={questionsToText(parseQuestions(config.questions))}
            />
          </Field>
          <div className="form-actions span-2">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
            <span className="muted small">
              DiscordID e nome Discord vengono acquisiti automaticamente e registrati nella richiesta.
            </span>
          </div>
        </form>
      </Card>

      <Card
        title="Richieste"
        description="Storico completo delle compilazioni con esito e ruolo assegnato."
        actions={
          <form method="get" className="inline-form">
            <select name="status" defaultValue={filter} aria-label="Filtro stato">
              <option value="all">Tutte</option>
              <option value="APPROVED">Approvate</option>
              <option value="PENDING">In attesa</option>
              <option value="REVOKED">Revocate</option>
              <option value="REJECTED">Rifiutate</option>
            </select>
            <button type="submit" className="btn sm">
              Filtra
            </button>
          </form>
        }
        tight
      >
        {requests.length === 0 ? (
          <Empty>Nessuna richiesta registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Utente</th>
                  <th>IC / Steam</th>
                  <th>Tipo</th>
                  <th>Stato</th>
                  <th>Dettaglio</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => {
                  const extra = (request.extra as Record<string, string> | null) ?? {};
                  return (
                    <tr key={request.id}>
                      <td className="num">{formatDateTime(request.createdAt)}</td>
                      <td>
                        <div className="mono-cell">{request.discordTag}</div>
                        <div className="muted small">{request.discordId}</div>
                      </td>
                      <td>
                        <div>{request.icName}</div>
                        <div className="mono-cell muted">{request.steamHex}</div>
                      </td>
                      <td className="small">{request.assistanceType}</td>
                      <td>
                        <Badge tone={statusTone(request.status)}>{ACCESS_STATUS_LABELS[request.status]}</Badge>
                        {request.error ? <div className="small" style={{ color: "#dd9189" }}>{request.error}</div> : null}
                      </td>
                      <td className="small">
                        <details>
                          <summary className="muted" style={{ cursor: "pointer" }}>
                            Apri
                          </summary>
                          <div style={{ marginTop: 6 }}>
                            <div>
                              <span className="muted">Steam ID:</span> {request.steamId}
                            </div>
                            <div>
                              <span className="muted">Whitelist:</span> {request.whitelistStatus}
                            </div>
                            <div>
                              <span className="muted">Descrizione:</span> {request.description}
                            </div>
                            <div>
                              <span className="muted">Ruolo:</span> {request.grantedRoleId ?? "—"}
                            </div>
                            {Object.entries(extra)
                              .filter(
                                ([key]) =>
                                  !["ic_name", "steam_hex", "steam_id", "whitelist", "assistance_type", "description"].includes(
                                    key,
                                  ),
                              )
                              .map(([key, value]) => (
                                <div key={key}>
                                  <span className="muted">{key}:</span> {value}
                                </div>
                              ))}
                            {request.revokeReason ? (
                              <div style={{ color: "#dd9189" }}>{request.revokeReason}</div>
                            ) : null}
                          </div>
                        </details>
                      </td>
                      <td className="actions">
                        {request.status === "APPROVED" ? (
                          <form action={revokeAccessAction}>
                            <input type="hidden" name="requestId" value={request.id} />
                            <button type="submit" className="btn sm danger">
                              Revoca
                            </button>
                          </form>
                        ) : (
                          <form action={restoreAccessAction}>
                            <input type="hidden" name="requestId" value={request.id} />
                            <button type="submit" className="btn sm">
                              Ripristina
                            </button>
                          </form>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Revoca automatica" description="Rimuove l'accesso quando l'utente perde un requisito configurato." tight>
        {rules.length === 0 ? (
          <Empty>Nessuna regola configurata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Regola</th>
                  <th>Tipo</th>
                  <th>Ruolo richiesto</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td>{rule.name}</td>
                    <td className="small muted">{rule.type === "ROLE_MISSING" ? "Perdita ruolo" : rule.type}</td>
                    <td className="mono-cell">{rule.roleId ?? "—"}</td>
                    <td>
                      <Badge tone={rule.enabled ? "ok" : "neutral"}>{rule.enabled ? "Attiva" : "Disattiva"}</Badge>
                    </td>
                    <td className="actions">
                      <form action={saveRevocationRuleAction}>
                        <input type="hidden" name="id" value={rule.id} />
                        <input type="hidden" name="name" value={rule.name} />
                        <input type="hidden" name="type" value={rule.type} />
                        <input type="hidden" name="roleId" value={rule.roleId ?? ""} />
                        <input type="hidden" name="enabled" value={rule.enabled ? "" : "on"} />
                        <button type="submit" className="btn sm">
                          {rule.enabled ? "Disattiva" : "Attiva"}
                        </button>
                      </form>
                      <form action={deleteRevocationRuleAction}>
                        <input type="hidden" name="id" value={rule.id} />
                        <button type="submit" className="btn sm danger">
                          Elimina
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div style={{ borderTop: "1px solid var(--border)", padding: 14 }}>
          <form action={saveRevocationRuleAction} className="form-grid">
            <Field label="Nome regola">
              <input type="text" name="name" placeholder="Requisito whitelist" required />
            </Field>
            <Field label="ID ruolo richiesto">
              <input type="text" name="roleId" placeholder="123456789012345678" />
            </Field>
            <input type="hidden" name="type" value="ROLE_MISSING" />
            <div className="field">
              <label>Attivazione</label>
              <label className="checkbox">
                <input type="checkbox" name="enabled" /> Regola attiva
              </label>
            </div>
            <div className="form-actions span-2">
              <button type="submit" className="btn">
                Aggiungi regola
              </button>
            </div>
          </form>
        </div>
      </Card>
    </>
  );
}
