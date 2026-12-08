import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { deleteManagementRoleAction, revokeRoleAction } from "../actions";
import { RoleForm } from "../role-form";

export const dynamic = "force-dynamic";

export default async function RoleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("admin.roles.manage");
  const { id } = await params;

  const role = await db.managementRole.findUnique({
    where: { id },
    include: {
      parent: true,
      children: true,
      assignments: { include: { member: true }, orderBy: { createdAt: "desc" } },
    },
  });
  if (!role) notFound();

  const [roles, discordRoles, logs] = await Promise.all([
    db.managementRole.findMany({ orderBy: [{ hierarchyLevel: "desc" }, { name: "asc" }] }),
    db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
    db.logEntry.findMany({
      where: { module: "roles", meta: { path: ["roleId"], equals: id } },
      orderBy: { createdAt: "desc" },
      take: 25,
    }),
  ]);

  const activeAssignments = role.assignments.filter((assignment) => assignment.active);

  return (
    <>
      <PageHeader
        title={role.name}
        description={`${role.category} · ${role.sitePermissions.length} permessi sito · ${role.discordRoleId ?? "nessun ruolo Discord"}`}
        actions={
          <Link href="/admin/roles" className="btn sm">
            Tutti i ruoli
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Livello" value={role.hierarchyLevel} />
        <Stat label="Membri attivi" value={activeAssignments.length} />
        <Stat label="Permessi" value={role.sitePermissions.length} />
        <Stat label="Stato" value={role.active ? "Attivo" : "Disattivo"} note={role.readOnly ? "sola lettura" : undefined} />
      </div>

      <Card title="Configurazione ruolo" description="Modificabile in qualsiasi momento; i permessi sono indipendenti.">
        <RoleForm role={role} roles={roles} discordRoles={discordRoles} />
      </Card>

      <div className="grid cols-2">
        <Card title="Membri assegnati" tight>
          {role.assignments.length === 0 ? (
            <Empty>Nessun membro assegnato.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Utente</th>
                    <th>Origine</th>
                    <th>Data</th>
                    <th>Stato</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {role.assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>
                        <Link href={`/admin/users/${assignment.memberId}`} className="link">
                          {assignment.member.discordUsername ?? assignment.member.icFirstName ?? assignment.memberId}
                        </Link>
                      </td>
                      <td className="small">{assignment.source}</td>
                      <td className="num">{formatDateTime(assignment.createdAt)}</td>
                      <td>
                        <Badge tone={assignment.active ? "ok" : "neutral"}>{assignment.active ? "Attivo" : "Revocato"}</Badge>
                      </td>
                      <td>
                        {assignment.active ? (
                          <form action={revokeRoleAction}>
                            <input type="hidden" name="memberId" value={assignment.memberId} />
                            <input type="hidden" name="roleId" value={role.id} />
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

        <Card title="Storico ruolo" tight>
          {logs.length === 0 ? (
            <Empty>Nessuna modifica registrata.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Operazione</th>
                    <th>Operatore</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="num">{formatDateTime(log.createdAt)}</td>
                      <td className="small">{log.action}</td>
                      <td className="small muted">{log.actorTag ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {!role.system ? (
        <Card title="Elimina ruolo" description="Il ruolo Discord collegato non viene eliminato dal server.">
          <form action={deleteManagementRoleAction}>
            <input type="hidden" name="id" value={role.id} />
            <button type="submit" className="btn danger">
              Elimina ruolo gestionale
            </button>
          </form>
        </Card>
      ) : null}
    </>
  );
}
