import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ROLE_LABELS, ROLE_PERMISSIONS } from "@/lib/permissions";
import { Badge, Card, Empty, Field, Notice, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createPanelUserAction, resetPasswordAction, updatePanelUserAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const current = await requireUser("discord.staff");
  const users = await db.panelUser.findMany({ orderBy: [{ role: "asc" }, { email: "asc" }] });

  return (
    <>
      <PageHeader
        title="Staff del pannello"
        description="Account e permessi indipendenti dai ruoli Discord. Le autorizzazioni sono verificate nel backend a ogni richiesta."
      />

      <Notice>
        I permessi delle sezioni derivano dal ruolo assegnato. Founder ha accesso totale; gli altri ruoli vedono solo le sezioni
        consentite. La disattivazione di un account interrompe immediatamente le sessioni attive.
      </Notice>

      <Card title="Account" tight>
        {users.length === 0 ? (
          <Empty>Nessun account configurato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Email</th>
                  <th>Ruolo</th>
                  <th>Discord ID</th>
                  <th>Ultimo accesso</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.displayName}</td>
                    <td className="mono-cell">{user.email}</td>
                    <td>
                      <Badge tone={user.role === "FOUNDER" ? "accent" : "neutral"}>{ROLE_LABELS[user.role]}</Badge>
                    </td>
                    <td className="mono-cell">{user.discordId ?? "—"}</td>
                    <td className="num">{formatDateTime(user.lastLoginAt)}</td>
                    <td>
                      <Badge tone={user.active ? "ok" : "danger"}>{user.active ? "Attivo" : "Disattivato"}</Badge>
                    </td>
                    <td className="actions">
                      <details>
                        <summary className="btn sm" style={{ display: "inline-flex" }}>
                          Gestisci
                        </summary>
                        <div style={{ textAlign: "left", minWidth: 280, paddingTop: 8 }}>
                          <form action={updatePanelUserAction} className="grid" style={{ gap: 6 }}>
                            <input type="hidden" name="id" value={user.id} />
                            <div className="field">
                              <label>Nome</label>
                              <input type="text" name="displayName" defaultValue={user.displayName} />
                            </div>
                            <div className="field">
                              <label>Ruolo</label>
                              <select name="role" defaultValue={user.role}>
                                {Object.entries(ROLE_LABELS).map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="field">
                              <label>Discord ID</label>
                              <input type="text" name="discordId" defaultValue={user.discordId ?? ""} />
                            </div>
                            <label className="checkbox">
                              <input type="checkbox" name="active" defaultChecked={user.active} /> Account attivo
                            </label>
                            <div className="row">
                              <button type="submit" className="btn sm primary">
                                Salva
                              </button>
                            </div>
                          </form>
                          <form action={resetPasswordAction} className="grid" style={{ gap: 6, marginTop: 10 }}>
                            <input type="hidden" name="id" value={user.id} />
                            <div className="field">
                              <label>Nuova password</label>
                              <input type="password" name="password" minLength={10} required />
                            </div>
                            <button type="submit" className="btn sm">
                              Reimposta password
                            </button>
                          </form>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <details className="disclosure">
        <summary>Nuovo account pannello</summary>
        <div className="disclosure-body">
          <form action={createPanelUserAction} className="form-grid">
            <Field label="Nome">
              <input type="text" name="displayName" required />
            </Field>
            <Field label="Email">
              <input type="email" name="email" required />
            </Field>
            <Field label="Password" hint="Minimo 10 caratteri.">
              <input type="password" name="password" minLength={10} required />
            </Field>
            <Field label="Ruolo">
              <select name="role" defaultValue="SUPPORT_MANAGER">
                {Object.entries(ROLE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Discord ID (facoltativo)">
              <input type="text" name="discordId" />
            </Field>
            <div className="form-actions span-2">
              <button type="submit" className="btn primary">
                Crea account
              </button>
            </div>
          </form>
          <div className="muted small" style={{ marginTop: 12 }}>
            Management: {ROLE_PERMISSIONS.MANAGEMENT.length} permessi · Responsabile Ticket:{" "}
            {ROLE_PERMISSIONS.TICKET_MANAGER.length} · EMS: {ROLE_PERMISSIONS.EMS.length}
          </div>
        </div>
      </details>
    </>
  );
}
