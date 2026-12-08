import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import {
  createApplicationAction,
  decideApplicationAction,
  saveActivityAction,
  saveAppointmentAction,
  saveFactionAction,
  saveTenderAction,
  setActivityStatusAction,
  setAppointmentStatusAction,
  setFactionStatusAction,
  setTenderStatusAction,
} from "./actions";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "tenders", label: "Bandi", permission: "site.tenders.manage" },
  { key: "applications", label: "Candidature", permission: "site.applications.manage" },
  { key: "factions", label: "Fazioni", permission: "site.factions.manage" },
  { key: "activities", label: "Attività", permission: "site.activities.manage" },
  { key: "appointments", label: "Appuntamenti", permission: "site.appointments.manage" },
];

export default async function RoleplayPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireUser();
  const { tab = "tenders" } = await searchParams;
  const allowed = (permission: string): boolean => hasPermission(user.permissions, permission);

  const [tenders, applications, factions, activities, appointments, members] = await Promise.all([
    db.tender.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.application.findMany({ orderBy: { createdAt: "desc" }, take: 80, include: { member: true } }),
    db.faction.findMany({ orderBy: { name: "asc" }, include: { leader: true } }),
    db.activity.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    db.appointment.findMany({ orderBy: { scheduledAt: "desc" }, take: 80, include: { member: true } }),
    db.member.findMany({ orderBy: { discordUsername: "asc" }, take: 300 }),
  ]);

  const visibleTabs = TABS.filter((entry) => allowed(entry.permission));

  return (
    <>
      <PageHeader title="Roleplay" description="Bandi, candidature, fazioni, attività e appuntamenti EMS/LSPD in un'unica sezione." />

      <div className="row" style={{ marginBottom: 16 }}>
        {visibleTabs.map((entry) => (
          <Link key={entry.key} className={entry.key === tab ? "btn sm primary" : "btn sm"} href={`/admin/roleplay?tab=${entry.key}`}>
            {entry.label}
          </Link>
        ))}
      </div>

      {visibleTabs.length === 0 ? <Empty>Nessuna sezione Roleplay autorizzata per il tuo profilo.</Empty> : null}

      {tab === "tenders" && allowed("site.tenders.manage") ? (
        <>
          <div className="grid cols-3" style={{ marginBottom: 16 }}>
            <Stat label="Bandi" value={tenders.length} />
            <Stat label="Aperti" value={tenders.filter((tender) => tender.status === "OPEN").length} />
            <Stat label="Chiusi" value={tenders.filter((tender) => tender.status !== "OPEN").length} />
          </div>
          <Card title="Bandi" tight>
            {tenders.length === 0 ? (
              <Empty>Nessun bando.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Titolo</th>
                      <th>Reparto</th>
                      <th>Scadenza</th>
                      <th>Stato</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {tenders.map((tender) => (
                      <tr key={tender.id}>
                        <td>{tender.title}</td>
                        <td className="small">{tender.department}</td>
                        <td className="num">{tender.deadline ? formatDateTime(tender.deadline) : "—"}</td>
                        <td>
                          <Badge tone={tender.status === "OPEN" ? "ok" : "neutral"}>{tender.status}</Badge>
                        </td>
                        <td>
                          <form action={setTenderStatusAction}>
                            <input type="hidden" name="id" value={tender.id} />
                            <input type="hidden" name="status" value={tender.status === "OPEN" ? "CLOSED" : "OPEN"} />
                            <button type="submit" className="btn sm ghost">
                              {tender.status === "OPEN" ? "Chiudi" : "Riapri"}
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
          <Card title="Nuovo bando">
            <form action={saveTenderAction} className="form-grid">
              <Field label="Titolo">
                <input type="text" name="title" required />
              </Field>
              <Field label="Reparto">
                <input type="text" name="department" placeholder="EMS, LSPD, Staff..." />
              </Field>
              <Field label="Scadenza">
                <input type="date" name="deadline" />
              </Field>
              <Field label="Descrizione" span>
                <textarea name="description" rows={3} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Pubblica bando
                </button>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {tab === "applications" && allowed("site.applications.manage") ? (
        <>
          <Card title="Candidature" tight>
            {applications.length === 0 ? (
              <Empty>Nessuna candidatura.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Candidato</th>
                      <th>Profilo</th>
                      <th>Data</th>
                      <th>Stato</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {applications.map((application) => (
                      <tr key={application.id}>
                        <td className="small">{application.type}</td>
                        <td>{application.applicantName}</td>
                        <td className="small muted">
                          {application.member ? (
                            <Link href={`/admin/users/${application.memberId}`} className="link">
                              {application.member.discordUsername ?? application.memberId}
                            </Link>
                          ) : (
                            application.discordId ?? "—"
                          )}
                        </td>
                        <td className="num">{formatDateTime(application.createdAt)}</td>
                        <td>
                          <Badge tone={application.status === "APPROVED" ? "ok" : application.status === "PENDING" ? "warn" : "danger"}>
                            {application.status}
                          </Badge>
                        </td>
                        <td>
                          {application.status === "PENDING" ? (
                            <div className="row">
                              <form action={decideApplicationAction}>
                                <input type="hidden" name="id" value={application.id} />
                                <input type="hidden" name="decision" value="APPROVED" />
                                <button type="submit" className="btn sm primary">
                                  Approva
                                </button>
                              </form>
                              <form action={decideApplicationAction}>
                                <input type="hidden" name="id" value={application.id} />
                                <input type="hidden" name="decision" value="REJECTED" />
                                <button type="submit" className="btn sm ghost">
                                  Rifiuta
                                </button>
                              </form>
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Nuova candidatura">
            <form action={createApplicationAction} className="form-grid">
              <Field label="Tipo">
                <select name="type" defaultValue="STAFF">
                  {["STAFF", "EMS", "LSPD", "STREAMER", "FAZIONE"].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Nome candidato">
                <input type="text" name="applicantName" required />
              </Field>
              <Field label="Profilo collegato">
                <select name="memberId" defaultValue="">
                  <option value="">— nessuno —</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.discordUsername ?? member.discordId ?? member.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Note" span>
                <textarea name="note" rows={3} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Registra candidatura
                </button>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {tab === "factions" && allowed("site.factions.manage") ? (
        <>
          <Card title="Fazioni" tight>
            {factions.length === 0 ? (
              <Empty>Nessuna fazione registrata.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Nome</th>
                      <th>Tipo</th>
                      <th>Leader</th>
                      <th>Stato</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {factions.map((faction) => (
                      <tr key={faction.id}>
                        <td>{faction.name}</td>
                        <td className="small">{faction.type}</td>
                        <td className="small muted">
                          {faction.leader ? (
                            <Link href={`/admin/users/${faction.leaderId}`} className="link">
                              {faction.leader.discordUsername ?? faction.leaderId}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <Badge tone={faction.status === "ACTIVE" ? "ok" : "neutral"}>{faction.status}</Badge>
                        </td>
                        <td>
                          <form action={setFactionStatusAction}>
                            <input type="hidden" name="id" value={faction.id} />
                            <input type="hidden" name="status" value={faction.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE"} />
                            <button type="submit" className="btn sm ghost">
                              {faction.status === "ACTIVE" ? "Archivia" : "Riattiva"}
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
          <Card title="Nuova fazione">
            <form action={saveFactionAction} className="form-grid">
              <Field label="Nome">
                <input type="text" name="name" required />
              </Field>
              <Field label="Tipo">
                <select name="type" defaultValue="CRIMINALE">
                  {["CRIMINALE", "LEGALE", "ISTITUZIONE", "ALTRO"].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Leader">
                <select name="leaderId" defaultValue="">
                  <option value="">— nessuno —</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.discordUsername ?? member.discordId ?? member.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Note" span>
                <textarea name="notes" rows={2} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Crea fazione
                </button>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {tab === "activities" && allowed("site.activities.manage") ? (
        <>
          <Card title="Attività" tight>
            {activities.length === 0 ? (
              <Empty>Nessuna attività.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Titolo</th>
                      <th>Tipo</th>
                      <th>Programmata</th>
                      <th>Stato</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((activity) => (
                      <tr key={activity.id}>
                        <td>{activity.title}</td>
                        <td className="small">{activity.type}</td>
                        <td className="num">{activity.scheduledAt ? formatDateTime(activity.scheduledAt) : "—"}</td>
                        <td>
                          <Badge tone={activity.status === "DONE" ? "neutral" : "warn"}>{activity.status}</Badge>
                        </td>
                        <td>
                          <form action={setActivityStatusAction}>
                            <input type="hidden" name="id" value={activity.id} />
                            <input type="hidden" name="status" value={activity.status === "DONE" ? "PLANNED" : "DONE"} />
                            <button type="submit" className="btn sm ghost">
                              {activity.status === "DONE" ? "Riapri" : "Completa"}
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
          <Card title="Nuova attività">
            <form action={saveActivityAction} className="form-grid">
              <Field label="Titolo">
                <input type="text" name="title" required />
              </Field>
              <Field label="Tipo">
                <select name="type" defaultValue="EVENTO">
                  {["EVENTO", "OPERAZIONE", "RIUNIONE", "ALTRO"].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Data">
                <input type="datetime-local" name="scheduledAt" />
              </Field>
              <Field label="Note" span>
                <textarea name="notes" rows={2} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Crea attività
                </button>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {tab === "appointments" && allowed("site.appointments.manage") ? (
        <>
          <Card title="Appuntamenti EMS / LSPD" tight>
            {appointments.length === 0 ? (
              <Empty>Nessun appuntamento.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Reparto</th>
                      <th>Richiedente</th>
                      <th>Motivo</th>
                      <th>Data</th>
                      <th>Stato</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {appointments.map((appointment) => (
                      <tr key={appointment.id}>
                        <td>{appointment.department}</td>
                        <td className="small">{appointment.applicantName}</td>
                        <td className="small muted">{appointment.reason || "—"}</td>
                        <td className="num">
                          {appointment.scheduledAt
                            ? formatDateTime(appointment.scheduledAt)
                            : appointment.requestedSlot || "—"}
                        </td>
                        <td>
                          <Badge tone={appointment.status === "CONFIRMED" ? "ok" : appointment.status === "CANCELLED" ? "danger" : "warn"}>
                            {appointment.status}
                          </Badge>
                        </td>
                        <td>
                          <div className="row">
                            <form action={setAppointmentStatusAction}>
                              <input type="hidden" name="id" value={appointment.id} />
                              <input type="hidden" name="status" value="CONFIRMED" />
                              <button type="submit" className="btn sm primary">
                                Conferma
                              </button>
                            </form>
                            <form action={setAppointmentStatusAction}>
                              <input type="hidden" name="id" value={appointment.id} />
                              <input type="hidden" name="status" value="COMPLETED" />
                              <button type="submit" className="btn sm ghost">
                                Completato
                              </button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card title="Nuovo appuntamento">
            <form action={saveAppointmentAction} className="form-grid">
              <Field label="Reparto">
                <select name="department" defaultValue="EMS">
                  <option value="EMS">EMS</option>
                  <option value="LSPD">LSPD</option>
                </select>
              </Field>
              <Field label="Richiedente">
                <input type="text" name="applicantName" required />
              </Field>
              <Field label="Data e ora">
                <input type="datetime-local" name="scheduledAt" required />
              </Field>
              <Field label="Profilo collegato">
                <select name="memberId" defaultValue="">
                  <option value="">— nessuno —</option>
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.discordUsername ?? member.discordId ?? member.id}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Motivo" span>
                <textarea name="reason" rows={2} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Crea appuntamento
                </button>
              </div>
            </form>
          </Card>
        </>
      ) : null}
    </>
  );
}
