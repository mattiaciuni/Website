import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, Notice, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { deleteRuleAction, saveRuleAction, toggleRuleAction } from "./actions";
import type { NicknameRule } from "@prisma/client";

export const dynamic = "force-dynamic";

function RuleForm({ rule }: { rule?: NicknameRule }) {
  return (
    <form action={saveRuleAction} className="form-grid">
      {rule ? <input type="hidden" name="id" value={rule.id} /> : null}
      <Field label="Nome regola">
        <input type="text" name="label" defaultValue={rule?.label ?? ""} placeholder="Staff" required />
      </Field>
      <Field label="ID ruolo Discord">
        <input type="text" name="roleId" defaultValue={rule?.roleId ?? ""} placeholder="123456789012345678" required />
      </Field>
      <Field label="Prefisso" hint="Applicato nel formato con {prefix}.">
        <input type="text" name="prefix" defaultValue={rule?.prefix ?? ""} placeholder="[STAFF]" />
      </Field>
      <Field label="Formato nickname" hint="Variabili disponibili: {prefix} e {name}.">
        <input type="text" name="format" defaultValue={rule?.format ?? "{prefix} {name}"} />
      </Field>
      <Field label="Priorità" hint="In caso di più ruoli vince la priorità più alta.">
        <input type="number" name="priority" defaultValue={rule?.priority ?? 0} />
      </Field>
      <Field label="Origine nome">
        <select name="nameSource" defaultValue={rule?.nameSource ?? "NICKNAME"}>
          <option value="NICKNAME">Nickname attuale</option>
          <option value="USERNAME">Username Discord</option>
        </select>
      </Field>
      <Field label="Ruoli di eccezione (ID separati da virgola)" hint="Se presenti, la regola non viene applicata.">
        <input type="text" name="exceptionsRoleIds" defaultValue={(rule?.exceptionsRoleIds ?? []).join(", ")} />
      </Field>
      <Field label="Lunghezza massima" hint="Limite Discord: 32 caratteri.">
        <input type="number" name="maxLength" min={2} max={32} defaultValue={rule?.maxLength ?? 32} />
      </Field>
      <div className="field">
        <label>Opzioni</label>
        <label className="checkbox">
          <input type="checkbox" name="restoreOnRemoval" defaultChecked={rule?.restoreOnRemoval ?? true} /> Ripristina il nickname alla rimozione del ruolo
        </label>
        <label className="checkbox">
          <input type="checkbox" name="enabled" defaultChecked={rule?.enabled ?? true} /> Regola attiva
        </label>
      </div>
      <div className="form-actions span-2">
        <button type="submit" className="btn primary">
          {rule ? "Salva regola" : "Crea regola"}
        </button>
      </div>
    </form>
  );
}

export default async function RolesPage() {
  await requireUser("discord.roles");
  const [rules, history] = await Promise.all([
    db.nicknameRule.findMany({ orderBy: [{ priority: "desc" }, { label: "asc" }] }),
    db.nicknameChange.findMany({ orderBy: { createdAt: "desc" }, take: 30 }),
  ]);

  return (
    <>
      <PageHeader
        title="Ruoli e nickname"
        description="Automazioni nickname collegate ai ruoli Discord, con priorità, eccezioni e storico delle modifiche."
      />

      <Notice>
        Il bot modifica il nickname solo quando esiste una regola attiva e autorizzata per il ruolo ricevuto. Se il ruolo del
        membro è superiore a quello del bot o manca il permesso &quot;Gestisci nickname&quot;, l&apos;operazione viene registrata come errore nei log.
      </Notice>

      <Card title="Regole attive" tight>
        {rules.length === 0 ? (
          <Empty>Nessuna regola configurata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Priorità</th>
                  <th>Regola</th>
                  <th>ID ruolo</th>
                  <th>Prefisso</th>
                  <th>Formato</th>
                  <th>Eccezioni</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rules.map((rule) => (
                  <tr key={rule.id}>
                    <td className="num">{rule.priority}</td>
                    <td>{rule.label}</td>
                    <td className="mono-cell">{rule.roleId}</td>
                    <td className="mono-cell">{rule.prefix}</td>
                    <td className="mono-cell">{rule.format}</td>
                    <td className="num">{rule.exceptionsRoleIds.length}</td>
                    <td>
                      <Badge tone={rule.enabled ? "ok" : "neutral"}>{rule.enabled ? "Attiva" : "Disattiva"}</Badge>
                    </td>
                    <td className="actions">
                      <form action={toggleRuleAction}>
                        <input type="hidden" name="id" value={rule.id} />
                        <button type="submit" className="btn sm">
                          {rule.enabled ? "Disattiva" : "Attiva"}
                        </button>
                      </form>
                      <form action={deleteRuleAction}>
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
      </Card>

      {rules.map((rule) => (
        <details className="disclosure" key={rule.id}>
          <summary>Modifica regola · {rule.label}</summary>
          <div className="disclosure-body">
            <RuleForm rule={rule} />
          </div>
        </details>
      ))}

      <details className="disclosure">
        <summary>Nuova regola nickname</summary>
        <div className="disclosure-body">
          <RuleForm />
        </div>
      </details>

      <Card title="Storico modifiche" description="Ultime 30 operazioni di rinomina eseguite dal bot." tight>
        {history.length === 0 ? (
          <Empty>Nessuna modifica registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Utente</th>
                  <th>Prima</th>
                  <th>Dopo</th>
                  <th>Esito</th>
                </tr>
              </thead>
              <tbody>
                {history.map((change) => (
                  <tr key={change.id}>
                    <td className="num">{formatDateTime(change.createdAt)}</td>
                    <td className="mono-cell">{change.discordId}</td>
                    <td>{change.before ?? "—"}</td>
                    <td>{change.after ?? "—"}</td>
                    <td>
                      {change.success ? (
                        <Badge tone="ok">Applicata</Badge>
                      ) : (
                        <Badge tone="danger">{change.error ?? "Errore"}</Badge>
                      )}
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
