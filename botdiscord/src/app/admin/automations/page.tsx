import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime, relativeTime } from "@/lib/format";
import { deleteAutomationAction, saveAutomationAction, toggleAutomationAction } from "./actions";

export const dynamic = "force-dynamic";

const TRIGGERS: { key: string; label: string }[] = [
  { key: "MEMBER_JOIN", label: "Un utente entra nel server" },
  { key: "MEMBER_VERIFIED", label: "Un utente viene verificato" },
  { key: "ROLE_ASSIGNED", label: "Un utente riceve un ruolo" },
  { key: "ROLE_REMOVED", label: "Un utente perde un ruolo" },
  { key: "WHITELIST_APPROVED", label: "Una whitelist viene approvata" },
  { key: "APPLICATION_APPROVED", label: "Una candidatura viene approvata" },
  { key: "TICKET_OPENED", label: "Un ticket viene aperto" },
  { key: "TICKET_CLOSED", label: "Un ticket viene chiuso" },
  { key: "APPOINTMENT_CONFIRMED", label: "Un appuntamento viene confermato" },
];

const EXAMPLE = JSON.stringify(
  [
    { type: "ASSIGN_ROLE", roleId: "123456789012345678" },
    { type: "NICKNAME", format: "{name}" },
    { type: "LOG", message: "Ruolo assegnato automaticamente" },
  ],
  null,
  2,
);

export default async function AutomationsPage({
  searchParams,
}: {
  searchParams: Promise<{ edit?: string }>;
}) {
  await requireUser("admin.automations.manage");
  const { edit } = await searchParams;

  const [automations, editing] = await Promise.all([
    db.automation.findMany({ orderBy: { createdAt: "desc" } }),
    edit ? db.automation.findUnique({ where: { id: edit } }) : Promise.resolve(null),
  ]);

  return (
    <>
      <PageHeader
        title="Automazioni"
        description="Regole QUANDO / ALLORA eseguite dal bot: ruoli, nickname, messaggi, profili, log e notifiche."
      />

      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <Stat label="Regole" value={automations.length} />
        <Stat label="Attive" value={automations.filter((automation) => automation.enabled).length} />
        <Stat label="Esecuzioni" value={automations.reduce((total, automation) => total + automation.runCount, 0)} />
      </div>

      <Card title="Regole configurate" tight>
        {automations.length === 0 ? (
          <Empty>Nessuna automazione: crea la prima qui sotto.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Trigger</th>
                  <th>Azioni</th>
                  <th>Esecuzioni</th>
                  <th>Ultima</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {automations.map((automation) => {
                  const actions = Array.isArray(automation.actions) ? (automation.actions as unknown[]) : [];
                  return (
                    <tr key={automation.id}>
                      <td>
                        <strong>{automation.name}</strong>
                      </td>
                      <td className="small">{TRIGGERS.find((trigger) => trigger.key === automation.trigger)?.label ?? automation.trigger}</td>
                      <td className="num">{actions.length}</td>
                      <td className="num">{automation.runCount}</td>
                      <td className="num">{automation.lastRunAt ? relativeTime(automation.lastRunAt) : "—"}</td>
                      <td>
                        <Badge tone={automation.enabled ? "ok" : "neutral"}>{automation.enabled ? "Attiva" : "Disattiva"}</Badge>
                      </td>
                      <td>
                        <div className="row">
                          <Link href={`/admin/automations?edit=${automation.id}`} className="btn sm">
                            Modifica
                          </Link>
                          <form action={toggleAutomationAction}>
                            <input type="hidden" name="id" value={automation.id} />
                            <button type="submit" className="btn sm ghost">
                              {automation.enabled ? "Disattiva" : "Attiva"}
                            </button>
                          </form>
                          <form action={deleteAutomationAction}>
                            <input type="hidden" name="id" value={automation.id} />
                            <button type="submit" className="btn sm ghost">
                              Elimina
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title={editing ? `Modifica "${editing.name}"` : "Nuova automazione"}
        description={'Condizioni: oggetto JSON (es. {"department":"EMS"}). Azioni: array JSON con type.'}
      >
        <form action={saveAutomationAction} className="form-grid">
          {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
          <Field label="Nome">
            <input type="text" name="name" defaultValue={editing?.name ?? ""} required />
          </Field>
          <Field label="QUANDO (trigger)">
            <select name="trigger" defaultValue={editing?.trigger ?? "MEMBER_JOIN"}>
              {TRIGGERS.map((trigger) => (
                <option key={trigger.key} value={trigger.key}>
                  {trigger.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Condizioni (JSON)" hint='Vuoto = sempre. Es. {"category":"supporto"}'>
            <input type="text" name="conditions" defaultValue={JSON.stringify(editing?.conditions ?? {})} />
          </Field>
          <Field label="Azioni (array JSON)" span hint="Tipi: ASSIGN_ROLE, REMOVE_ROLE, NICKNAME, SEND_MESSAGE, UPDATE_PROFILE, APPLICATION_STATUS, NOTIFY, LOG.">
            <textarea name="actions" rows={7} defaultValue={editing ? JSON.stringify(editing.actions, null, 2) : EXAMPLE} />
          </Field>
          <label className="check-row">
            <input type="checkbox" name="enabled" defaultChecked={editing?.enabled ?? true} />
            <span>Attiva</span>
          </label>
          <div className="field">
            <button type="submit" className="btn primary">
              {editing ? "Salva automazione" : "Crea automazione"}
            </button>
          </div>
        </form>
        <p className="muted small" style={{ marginTop: 10 }}>
          Azioni disponibili: <span className="mono-cell">ASSIGN_ROLE roleId</span>,{" "}
          <span className="mono-cell">REMOVE_ROLE roleId</span>, <span className="mono-cell">NICKNAME format</span>,{" "}
          <span className="mono-cell">SEND_MESSAGE channelId content</span>,{" "}
          <span className="mono-cell">UPDATE_PROFILE field value</span>,{" "}
          <span className="mono-cell">APPLICATION_STATUS status</span>,{" "}
          <span className="mono-cell">NOTIFY content</span>, <span className="mono-cell">LOG message</span>.
        </p>
      </Card>
    </>
  );
}
