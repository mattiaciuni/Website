import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission, PERMISSION_GROUPS } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, PageTabs } from "@/components/ui";
import { CopyableId } from "@/components/registry-controls";
import { ticketScope } from "@/server/ticket-access";
import { formatDateTime, relativeTime, TICKET_STATUS_LABELS } from "@/lib/format";
import {
  addOverrideAction,
  assignManagementRoleAction,
  removeOverrideAction,
  revokeManagementRoleAction,
  setVerificationAction,
  updateMemberAction,
} from "../actions";

export const dynamic = "force-dynamic";

const WHITELIST_LABELS: Record<string, string> = {
  NONE: "Non richiesta",
  PENDING: "In attesa",
  IN_REVIEW: "In valutazione",
  INTERVIEW: "Colloquio richiesto",
  APPROVED: "Approvata",
  REJECTED: "Negata",
  POSTPONED: "Rimandata",
};

export default async function UserProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser("site.users.view");
  const { id } = await params;
  const { tab } = await searchParams;
  const canEdit = hasPermission(user.permissions, "site.users.edit");
  const canRoles = hasPermission(user.permissions, "admin.roles.manage");
  const canPermissions = hasPermission(user.permissions, "admin.permissions.manage");
  const canWhitelist = hasPermission(user.permissions, "site.whitelist.approve");
  const canSeeWhitelist = canWhitelist || hasPermission(user.permissions, "site.whitelist.view");
  const canTickets = hasPermission(user.permissions, "discord.tickets.view");
  const canNotes = hasPermission(user.permissions, "site.citizens.notes");
  const canReview = hasPermission(user.permissions, "hub.feedback.view") || hasPermission(user.permissions, "discord.staff");
  const canLog = hasPermission(user.permissions, "admin.logs.view");
  const canApplications = hasPermission(user.permissions, "site.applications.manage");
  const canAppointments = hasPermission(user.permissions, "site.appointments.manage");
  const tabs = [
    { key: "overview", label: "Overview", visible: true },
    { key: "roles", label: "Ruoli e organizzazione", visible: true },
    { key: "whitelist", label: "Whitelist", visible: canSeeWhitelist },
    { key: "tickets", label: "Ticket", visible: canTickets },
    { key: "roleplay", label: "Candidature e appuntamenti", visible: canApplications || canAppointments },
    { key: "activity", label: "Attività", visible: canLog },
    { key: "notes", label: "Note e valutazioni", visible: canNotes || canReview },
  ].filter((entry) => entry.visible);
  const active = tabs.find((entry) => entry.key === tab)?.key ?? "overview";

  const member = await db.member.findUnique({
    where: { id },
    include: {
      panelUser: active === "overview" ? { select: { email: true, role: true } } : false,
      assignments: { include: { role: true }, orderBy: { createdAt: "desc" } },
      overrides: active === "roles" && canPermissions ? { orderBy: { permission: "asc" } } : false,
      whitelists: active === "whitelist" ? { orderBy: { createdAt: "desc" }, take: 10 } : false,
      applications: active === "roleplay" && canApplications ? { orderBy: { createdAt: "desc" }, take: 10 } : false,
      appointments: active === "roleplay" && canAppointments ? { orderBy: { scheduledAt: "desc" }, take: 10 } : false,
      attentionRecords: active === "notes" && canNotes ? { orderBy: { createdAt: "desc" }, take: 20 } : false,
    },
  });
  if (!member) notFound();
  const scope = active === "tickets" ? await ticketScope(user) : null;

  const [roles, discordRoles, tickets, logs, factions, staffReviews] = await Promise.all([
    active === "roles" && canRoles ? db.managementRole.findMany({ where: { active: true }, orderBy: [{ hierarchyLevel: "desc" }, { name: "asc" }] }) : [],
    active === "overview" ? db.discordRoleSnapshot.findMany({ where: { roleId: { in: member.discordRoleIds } }, orderBy: { position: "desc" } }) : [],
    member.discordId && scope
      ? db.ticket.findMany({ where: { ownerId: member.discordId, categoryId: scope.all ? undefined : { in: scope.categoryIds } }, orderBy: { createdAt: "desc" }, take: 10, include: { category: true } })
      : Promise.resolve([]),
    active === "activity" ? db.logEntry.findMany({
      where: member.discordId ? { OR: [{ targetId: member.discordId }, { meta: { path: ["memberId"], equals: member.id } }] } : { meta: { path: ["memberId"], equals: member.id } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }) : [],
    active === "overview" ? db.faction.findMany({ where: { leaderId: member.id } }) : [],
    member.discordId && active === "notes" && canReview
      ? db.staffReview.findMany({
          where: { staffDiscordId: member.discordId },
          orderBy: { createdAt: "desc" },
          take: 10,
        })
      : Promise.resolve([]),
  ]);

  const activeAssignments = member.assignments.filter((assignment) => assignment.active);
  const latestWhitelist = member.whitelists?.[0] ?? null;
  const displayName = member.discordUsername ?? ([member.icFirstName, member.icLastName].filter(Boolean).join(" ") || "Profilo utente");
  const avatar = member.discordAvatar && /^https:\/\/cdn\.discordapp\.com\/(?:avatars|embed\/avatars)\//.test(member.discordAvatar) ? member.discordAvatar : null;

  return (
    <>
      <header className="profile-header">
        {avatar ? <img className="avatar-initials" src={avatar} alt="" width={48} height={48} /> : <span className="avatar-initials" aria-hidden="true">{displayName.slice(0, 2).toUpperCase()}</span>}
        <PageHeader title={displayName} description={[member.icFirstName, member.icLastName].filter(Boolean).join(" ") || undefined} />
        <Link href="/admin/users" className="btn">Tutti gli utenti</Link>
      </header>
      <div className="row profile-identifiers">
        {member.discordId ? <CopyableId value={member.discordId} /> : <span className="muted small">Discord non collegato</span>}
        <Badge tone={member.verificationStatus === "VERIFIED" ? "ok" : "neutral"}>{member.verificationStatus === "VERIFIED" ? "Verificato" : "Non verificato"}</Badge>
        <Badge tone={member.whitelistStatus === "APPROVED" ? "ok" : "neutral"}>Whitelist: {WHITELIST_LABELS[member.whitelistStatus]}</Badge>
        {activeAssignments.length ? <span className="muted small">{activeAssignments.map((assignment) => assignment.role.name).join(", ")}</span> : null}
      </div>
      <PageTabs label="Profilo utente" items={tabs.map((entry) => ({ href: `/admin/users/${id}${entry.key === "overview" ? "" : `?tab=${entry.key}`}`, label: entry.label, active: entry.key === active }))} />

      {active === "overview" ? (
        <Card title="Dati profilo" description="Anagrafica unica del gestionale.">
          {canEdit ? (
            <form action={updateMemberAction} className="form-grid">
              <input type="hidden" name="id" value={member.id} />
              <Field label="Nome IC">
                <input type="text" name="icFirstName" defaultValue={member.icFirstName ?? ""} />
              </Field>
              <Field label="Cognome IC">
                <input type="text" name="icLastName" defaultValue={member.icLastName ?? ""} />
              </Field>
              <Field label="Steam Hex">
                <input type="text" name="steamHex" defaultValue={member.steamHex ?? ""} />
              </Field>
              <Field label="Steam ID">
                <input type="text" name="steamId" defaultValue={member.steamId ?? ""} />
              </Field>
              <Field label="Discord username">
                <input type="text" name="discordUsername" defaultValue={member.discordUsername ?? ""} />
              </Field>
              <Field label="Data di nascita">
                <input type="date" name="birthDate" defaultValue={member.birthDate?.toISOString().slice(0, 10) ?? ""} />
              </Field>
              <Field label="Età dichiarata">
                <input type="number" name="declaredAge" min={0} max={120} defaultValue={member.declaredAge ?? ""} />
              </Field>
              <Field label="Stato cittadino">
                <select name="citizenStatus" defaultValue={member.citizenStatus}>
                  <option value="ACTIVE">Attivo</option>
                  <option value="WATCH">Da monitorare</option>
                  <option value="SUSPENDED">Sospeso</option>
                  <option value="ARCHIVED">Archiviato</option>
                </select>
              </Field>
              <Field label="Note interne" span>
                <textarea name="notes" defaultValue={member.notes ?? ""} rows={3} />
              </Field>
              <div className="field">
                <button type="submit" className="btn primary">
                  Salva profilo
                </button>
              </div>
            </form>
          ) : (
            <div className="kv">
              <div>Nome IC</div>
              <div>{[member.icFirstName, member.icLastName].filter(Boolean).join(" ") || "—"}</div>
              <div>Avatar Discord</div>
              <div>
                {member.discordAvatar ? (
                  <img src={member.discordAvatar} alt="Avatar Discord" width={32} height={32} style={{ borderRadius: "50%" }} />
                ) : (
                  "—"
                )}
              </div>
              <div>Data di nascita</div>
              <div>{member.birthDate ? member.birthDate.toLocaleDateString("it-IT") : "—"}</div>
              <div>Età dichiarata</div>
              <div>{member.declaredAge ?? "—"}</div>
              <div>Stato cittadino</div>
              <div>{member.citizenStatus}</div>
              <div>Steam Hex</div>
              <div className="mono-cell">{member.steamHex ?? "—"}</div>
              <div>Steam ID</div>
              <div className="mono-cell">{member.steamId ?? "—"}</div>
            </div>
          )}
          <div className="kv" style={{ marginTop: 12 }}>
            <div>Registrato</div>
            <div>{formatDateTime(member.createdAt)}</div>
            <div>Ultimo accesso</div>
            <div>{member.lastSeenAt ? formatDateTime(member.lastSeenAt) : "—"}</div>
            <div>Account pannello</div>
            <div>{member.panelUser ? `${member.panelUser.email} (${member.panelUser.role})` : "non collegato"}</div>
            <div>Fazioni guidate</div>
            <div>{factions.length > 0 ? factions.map((faction) => faction.name).join(", ") : "—"}</div>
            <div>Stato Discord</div>
            <div>
              <Badge tone={member.verificationStatus === "VERIFIED" ? "ok" : "warn"}>
                {member.verificationStatus === "VERIFIED" ? "Verificato" : "Non verificato"}
              </Badge>
            </div>
            <div>Data verifica</div>
            <div>{member.verifiedAt ? formatDateTime(member.verifiedAt) : "—"}</div>
            <div>Richiesta whitelist</div>
            <div>
              {latestWhitelist
                ? `${formatDateTime(latestWhitelist.createdAt)} · ${relativeTime(latestWhitelist.createdAt)}`
                : "—"}
            </div>
            <div>Attesa whitelist</div>
            <div>
              {latestWhitelist && latestWhitelist.status === "PENDING"
                ? relativeTime(latestWhitelist.createdAt)
                : latestWhitelist?.status === "APPROVED"
                  ? "approvata"
                  : "—"}
            </div>
            <div>Ruoli Discord attuali</div>
            <div className="small">
              {member.discordRoleIds.length > 0
                ? member.discordRoleIds
                    .map((roleId) => discordRoles.find((role) => role.roleId === roleId)?.name ?? roleId)
                    .join(", ")
                : "—"}
            </div>
          </div>
          {canEdit ? (
            <form action={setVerificationAction} className="row" style={{ marginTop: 12 }}>
              <input type="hidden" name="memberId" value={member.id} />
              <input type="hidden" name="verified" value={member.verificationStatus === "VERIFIED" ? "false" : "true"} />
              <button type="submit" className="btn sm">
                {member.verificationStatus === "VERIFIED" ? "Rimuovi verifica" : "Segna come verificato"}
              </button>
            </form>
          ) : null}
        </Card>) : null}

      {active === "roles" ? (
        <Card title="Ruoli gestionali" description="Ruoli Riverside collegati ai ruoli Discord reali.">
          {canRoles ? (
            <form action={assignManagementRoleAction} className="row">
              <input type="hidden" name="memberId" value={member.id} />
              <select name="roleId" defaultValue="">
                <option value="">— seleziona ruolo —</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name} · {role.category}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn primary">
                Assegna
              </button>
            </form>
          ) : null}

          {member.assignments.length === 0 ? (
            <Empty>Nessun ruolo gestionale assegnato.</Empty>
          ) : (
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Ruolo</th>
                    <th>Origine</th>
                    <th>Assegnato</th>
                    <th>Stato</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {member.assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>{assignment.role.name}</td>
                      <td className="small">{assignment.source}</td>
                      <td className="num">{formatDateTime(assignment.createdAt)}</td>
                      <td>
                        <Badge tone={assignment.active ? "ok" : "neutral"}>{assignment.active ? "Attivo" : "Revocato"}</Badge>
                      </td>
                      <td>
                        {assignment.active && canRoles ? (
                          <form action={revokeManagementRoleAction}>
                            <input type="hidden" name="memberId" value={member.id} />
                            <input type="hidden" name="roleId" value={assignment.roleId} />
                            <button type="submit" className="btn sm ghost">
                              Revoca
                            </button>
                          </form>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>) : null}

      {active === "whitelist" && canWhitelist ? (
        <Card title="Whitelist" description="Approvazione o rifiuto con aggiornamento del profilo e del ruolo Discord configurato.">
          {latestWhitelist ? (
            <>
              <div className="kv">
                <div>Stato</div>
                <div>
                  <Badge tone={latestWhitelist.status === "APPROVED" ? "ok" : latestWhitelist.status === "PENDING" ? "warn" : "danger"}>
                    {WHITELIST_LABELS[latestWhitelist.status] ?? latestWhitelist.status}
                  </Badge>
                </div>
                <div>Richiesta</div>
                <div>{formatDateTime(latestWhitelist.createdAt)}</div>
                <div>Revisione</div>
                <div>
                  {latestWhitelist.reviewedByTag ? `${latestWhitelist.reviewedByTag} · ${formatDateTime(latestWhitelist.reviewedAt)}` : "—"}
                </div>
                <div>Background</div>
                <div className="small">{latestWhitelist.background.slice(0, 600)}</div>
              </div>
              <div className="row" style={{ marginTop: 10 }}>
                <Link href={`/admin/whitelist/${latestWhitelist.id}`} className="btn primary">
                  Apri scheda whitelist
                </Link>
              </div>
            </>
          ) : (
            <Empty>Nessuna richiesta whitelist per questo utente.</Empty>
          )}
          {member.whitelists.length > 1 ? (
            <div className="table-wrap" style={{ marginTop: 14 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Stato</th>
                    <th>Voce bianca</th>
                    <th>Staff</th>
                    <th>Prossimo tentativo</th>
                  </tr>
                </thead>
                <tbody>
                  {member.whitelists.map((row) => (
                    <tr key={row.id}>
                      <td className="num">{formatDateTime(row.createdAt)}</td>
                      <td className="small">{WHITELIST_LABELS[row.status] ?? row.status}</td>
                      <td className="small">{row.voiceStatus}</td>
                      <td className="small muted">{row.reviewedByTag ?? "—"}</td>
                      <td className="num">{formatDateTime(row.retryAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Card>
      ) : null}

      {active === "whitelist" && !canWhitelist ? <Card title="Candidature whitelist">
        {member.whitelists?.length ? member.whitelists.map((application) => <p key={application.id}><Link className="link" href={`/admin/whitelist/${application.id}`}>{formatDateTime(application.createdAt)} · {WHITELIST_LABELS[application.status]}</Link></p>) : <Empty>Nessuna candidatura.</Empty>}
      </Card> : null}

      {active === "notes" && canReview ? <Card title="Recensioni staff" description="Valutazioni interne collegate al profilo Discord." tight>
        {staffReviews.length === 0 ? (
          <Empty>Nessuna recensione.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Valutazione</th>
                  <th>Punti di forza</th>
                  <th>Miglioramenti</th>
                  <th>Autore</th>
                </tr>
              </thead>
              <tbody>
                {staffReviews.map((review) => (
                  <tr key={review.id}>
                    <td className="num">{formatDateTime(review.createdAt)}</td>
                    <td>{review.rating}/5</td>
                    <td className="small">{review.strengths ?? "—"}</td>
                    <td className="small">{review.improvements ?? "—"}</td>
                    <td className="small muted">{review.reviewerTag}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card> : null}

      {active === "notes" && canNotes ? <Card title="Attenzione e note interne" description="Segnalazioni distinte da sanzioni e whitelist." actions={<Link href="/admin/citizens/attention" className="btn sm ghost">Gestisci</Link>}>
        {member.attentionRecords.length === 0 ? (
          <Empty>Nessuna segnalazione.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Stato</th>
                  <th>Categoria</th>
                  <th>Motivazione</th>
                  <th>Staff</th>
                  <th>Data</th>
                  <th>Chiusa</th>
                </tr>
              </thead>
              <tbody>
                {member.attentionRecords.map((record) => (
                  <tr key={record.id}>
                    <td><Badge tone={record.resolvedAt ? "neutral" : "warn"}>{record.status}</Badge></td>
                    <td className="small">{record.category}</td>
                    <td className="small">{record.reason}</td>
                    <td className="small muted">{record.createdByTag}</td>
                    <td className="num">{formatDateTime(record.createdAt)}</td>
                    <td className="small">{record.resolvedAt ? formatDateTime(record.resolvedAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card> : null}

      {active === "roles" && canPermissions ? (
        <Card title="Eccezioni permessi" description="Permessi individuali che prevalgono sui ruoli gestionali.">
          <form action={addOverrideAction} className="row">
            <input type="hidden" name="memberId" value={member.id} />
            <select name="permission" defaultValue="">
              <option value="">— permesso —</option>
              {PERMISSION_GROUPS.map((group) => (
                <optgroup key={group.key} label={group.label}>
                  {group.permissions.map((permission) => (
                    <option key={permission.key} value={permission.key}>
                      {permission.key} · {permission.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <select name="effect" defaultValue="ALLOW">
              <option value="ALLOW">Concedi</option>
              <option value="DENY">Nega</option>
            </select>
            <input type="text" name="reason" placeholder="Motivo" />
            <button type="submit" className="btn primary">
              Salva eccezione
            </button>
          </form>
          {member.overrides.length === 0 ? (
            <Empty>Nessuna eccezione individuale.</Empty>
          ) : (
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Permesso</th>
                    <th>Effetto</th>
                    <th>Motivo</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {member.overrides.map((override) => (
                    <tr key={override.id}>
                      <td className="mono-cell">{override.permission}</td>
                      <td>
                        <Badge tone={override.effect === "ALLOW" ? "ok" : "danger"}>{override.effect}</Badge>
                      </td>
                      <td className="small muted">{override.reason ?? "—"}</td>
                      <td>
                        <form action={removeOverrideAction}>
                          <input type="hidden" name="id" value={override.id} />
                          <input type="hidden" name="memberId" value={member.id} />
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
      ) : null}

      {active === "tickets" ? <Card title="Ticket" description="Ticket Discord collegati al profilo." tight>
          {tickets.length === 0 ? (
            <Empty>Nessun ticket.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Categoria</th>
                    <th>Stato</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket) => (
                    <tr key={ticket.id}>
                      <td className="mono-cell"><Link href={`/admin/tickets?q=${ticket.number}`} className="link">#{String(ticket.number).padStart(4, "0")}</Link></td>
                      <td>{ticket.category.label}</td>
                      <td>
                        <Badge tone={ticket.status === "CLOSED" ? "neutral" : "accent"}>{TICKET_STATUS_LABELS[ticket.status] ?? ticket.status}</Badge>
                      </td>
                      <td className="num">{formatDateTime(ticket.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card> : null}

      {active === "roleplay" ? <Card title="Candidature e appuntamenti" tight>
          {!member.applications?.length && !member.appointments?.length ? (
            <Empty>Nessuna candidatura o appuntamento.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Dettaglio</th>
                    <th>Stato</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {member.applications?.map((application) => (
                    <tr key={application.id}>
                      <td className="small">Candidatura {application.type}</td>
                      <td className="small muted">{application.applicantName}</td>
                      <td>
                        <Badge tone={application.status === "APPROVED" ? "ok" : application.status === "PENDING" ? "warn" : "danger"}>
                          {application.status}
                        </Badge>
                      </td>
                      <td className="num">{formatDateTime(application.createdAt)}</td>
                    </tr>
                  ))}
                  {member.appointments?.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="small">Appuntamento {appointment.department}</td>
                      <td className="small muted">{appointment.reason || "—"}</td>
                      <td>
                        <Badge tone={appointment.status === "COMPLETED" ? "neutral" : appointment.status === "CANCELLED" ? "danger" : "warn"}>
                          {appointment.status}
                        </Badge>
                      </td>
                      <td className="num">{formatDateTime(appointment.scheduledAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card> : null}

      {active === "activity" ? <Card title="Storico attività" description="Log unificato delle operazioni che riguardano il profilo." tight>
        {logs.length === 0 ? (
          <Empty>Nessuna attività registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Origine</th>
                  <th>Modulo</th>
                  <th>Operazione</th>
                  <th>Operatore</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{formatDateTime(log.createdAt)}</td>
                    <td className="small">{log.source}</td>
                    <td className="small">{log.module}</td>
                    <td className="small">{log.action}</td>
                    <td className="small muted">{log.actorTag ?? "—"}</td>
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
