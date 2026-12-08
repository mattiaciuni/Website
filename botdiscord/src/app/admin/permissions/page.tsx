import { Fragment } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { PERMISSION_GROUPS } from "@/lib/permissions";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function PermissionsPage() {
  await requireUser("admin.permissions.manage");

  const [roles, overrides] = await Promise.all([
    db.managementRole.findMany({ orderBy: [{ hierarchyLevel: "desc" }, { name: "asc" }], include: { _count: { select: { assignments: true } } } }),
    db.permissionOverride.findMany({ include: { member: true }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  return (
    <>
      <PageHeader
        title="Permessi"
        description="RBAC centralizzato: ruoli gestionali, ereditarietà e eccezioni individuali. Verifica sempre nel backend."
        actions={
          <Link href="/admin/roles" className="btn sm">
            Gestisci ruoli
          </Link>
        }
      />

      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <Stat label="Ruoli gestionali" value={roles.length} />
        <Stat label="Permessi disponibili" value={PERMISSION_GROUPS.reduce((total, group) => total + group.permissions.length, 0)} />
        <Stat label="Eccezioni individuali" value={overrides.length} />
      </div>

      <Card title="Matrice permessi" description="Ogni ruolo è indipendente; il ruolo superiore aggiunge i propri permessi (ereditarietà)." tight>
        {roles.length === 0 ? (
          <Empty>Nessun ruolo gestionale configurato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data permission-matrix">
              <thead>
                <tr>
                  <th>Permesso</th>
                  {roles.map((role) => (
                    <th key={role.id}>
                      <Link href={`/admin/roles/${role.id}`} className="link">
                        {role.name}
                      </Link>
                      <div className="muted small">{role._count.assignments} membri</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERMISSION_GROUPS.map((group) => (
                  <Fragment key={group.key}>
                    <tr className="group-row">
                      <td colSpan={roles.length + 1}>{group.label}</td>
                    </tr>
                    {group.permissions.map((permission) => (
                      <tr key={permission.key}>
                        <td>
                          <span className="mono-cell small">{permission.key}</span>
                          <div className="muted small">{permission.label}</div>
                        </td>
                        {roles.map((role) => {
                          const direct = role.sitePermissions.includes(permission.key);
                          return (
                            <td key={`${role.id}-${permission.key}`} className="center">
                              {direct ? <span className="perm-dot" title="Assegnato" /> : <span className="muted">—</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Eccezioni individuali" description="Concessioni o negazioni che prevalgono sui ruoli." tight>
        {overrides.length === 0 ? (
          <Empty>Nessuna eccezione configurata. Si aggiungono dal profilo utente.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Utente</th>
                  <th>Permesso</th>
                  <th>Effetto</th>
                  <th>Motivo</th>
                  <th>Data</th>
                </tr>
              </thead>
              <tbody>
                {overrides.map((override) => (
                  <tr key={override.id}>
                    <td>
                      <Link href={`/admin/users/${override.memberId}`} className="link">
                        {override.member.discordUsername ?? override.member.icFirstName ?? override.memberId}
                      </Link>
                    </td>
                    <td className="mono-cell small">{override.permission}</td>
                    <td>
                      <Badge tone={override.effect === "ALLOW" ? "ok" : "danger"}>{override.effect}</Badge>
                    </td>
                    <td className="small muted">{override.reason ?? "—"}</td>
                    <td className="num">{formatDateTime(override.createdAt)}</td>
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
