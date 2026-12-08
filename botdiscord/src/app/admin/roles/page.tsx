import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { revokeRoleAction } from "./actions";
import { RoleForm } from "./role-form";

export const dynamic = "force-dynamic";

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await requireUser("admin.roles.manage");
  const { view } = await searchParams;

  const [roles, discordRoles, members, assignments] = await Promise.all([
    db.managementRole.findMany({ orderBy: [{ hierarchyLevel: "desc" }, { name: "asc" }], include: { _count: { select: { assignments: true } } } }),
    db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
    db.member.findMany({ orderBy: { discordUsername: "asc" }, take: 300 }),
    db.managementAssignment.findMany({
      where: { active: true },
      include: { role: true, member: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  const linked = roles.filter((role) => role.discordRoleId).length;
  const discordRoleMap = new Map(discordRoles.map((role) => [role.roleId, role]));
  const canManage = hasPermission(user.permissions, "admin.roles.manage");

  return (
    <>
      <PageHeader
        title="Ruoli"
        description="Unica pagina per i ruoli Riverside: gerarchia, ruolo Discord, permessi sito e membri assegnati."
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Ruoli gestionali" value={roles.length} />
        <Stat label="Collegati a Discord" value={linked} note={`${roles.length - linked} non collegati`} />
        <Stat label="Assegnazioni attive" value={assignments.length} />
        <Stat label="Utenti con ruoli" value={new Set(assignments.map((assignment) => assignment.memberId)).size} />
      </div>

      <div className="row" style={{ marginBottom: 16 }}>
        <Link className="btn sm" href="/admin/roles">
          Ruoli
        </Link>
        <Link className="btn sm" href="/admin/roles?view=assignments">
          Assegnazioni
        </Link>
        <Link className="btn sm" href="/admin/permissions">
          Permessi
        </Link>
      </div>

      {view === "assignments" ? (
        <Card title="Assegnazioni attive" description="Storico completo disponibile nei log e nel profilo utente." tight>
          {assignments.length === 0 ? (
            <Empty>Nessuna assegnazione attiva.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Utente</th>
                    <th>Ruolo</th>
                    <th>Origine</th>
                    <th>Assegnato da</th>
                    <th>Data</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>
                        <Link href={`/admin/users/${assignment.memberId}`} className="link">
                          {assignment.member.discordUsername ?? assignment.member.icFirstName ?? assignment.memberId}
                        </Link>
                      </td>
                      <td>{assignment.role.name}</td>
                      <td className="small">{assignment.source}</td>
                      <td className="small muted">{assignment.assignedByTag ?? "—"}</td>
                      <td className="num">{formatDateTime(assignment.createdAt)}</td>
                      <td>
                        {canManage ? (
                          <form action={revokeRoleAction}>
                            <input type="hidden" name="memberId" value={assignment.memberId} />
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
        </Card>
      ) : (
        <Card title="Ruoli gestionali" description="Il ruolo Discord collegato viene sincronizzato dal bot." tight>
          {roles.length === 0 ? (
            <Empty>Nessun ruolo gestionale configurato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Ruolo</th>
                    <th>Categoria</th>
                    <th>Ruolo Discord</th>
                    <th>Gerarchia</th>
                    <th>Permessi</th>
                    <th>Membri</th>
                    <th>Stato</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role) => {
                    const discordRole = role.discordRoleId ? discordRoleMap.get(role.discordRoleId) : undefined;
                    return (
                      <tr key={role.id}>
                        <td>
                          <span className="color-dot" style={{ background: `#${role.color.toString(16).padStart(6, "0")}` }} />
                          <strong>{role.name}</strong>
                        </td>
                        <td className="small">{role.category}</td>
                        <td className="small">
                          {role.discordRoleId ? (
                            <span className={discordRole ? "" : "muted"}>
                              {discordRole?.name ?? role.discordRoleId}
                              {!discordRole ? " · non trovato" : ""}
                            </span>
                          ) : (
                            <Badge tone="warn">non collegato</Badge>
                          )}
                        </td>
                        <td className="num">{role.hierarchyLevel}</td>
                        <td className="num">{role.sitePermissions.length}</td>
                        <td className="num">{role._count.assignments}</td>
                        <td>
                          <Badge tone={role.active ? "ok" : "neutral"}>{role.active ? "Attivo" : "Disattivo"}</Badge>
                        </td>
                        <td>
                          <Link href={`/admin/roles/${role.id}`} className="btn sm">
                            Apri
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card title="Nuovo ruolo gestionale" description="I permessi sono verificati nel backend a ogni richiesta.">
        <RoleForm roles={roles} discordRoles={discordRoles} />
      </Card>

      <p className="muted small">
        {members.length} profili disponibili per l&apos;assegnazione dal profilo utente. Eliminare un ruolo gestionale non elimina il ruolo Discord.
      </p>
    </>
  );
}
