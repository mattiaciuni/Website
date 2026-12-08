import { Shield } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Alert, Badge, PageHeader } from "@/components/ui/layout";
import { DiscordRoleMapping, RolesMatrix } from "@/components/admin/roles-matrix";

export const dynamic = "force-dynamic";

export default async function AdminRolesPage() {
  const actor = await requirePermission("roles.manage");

  const [roles, permissions] = await Promise.all([
    prisma.role.findMany({
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
      include: {
        permissions: { select: { permissionId: true } },
        _count: { select: { users: true } },
      },
    }),
    prisma.permission.findMany({ orderBy: [{ group: "asc" }, { label: "asc" }] }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="Sistema"
        title="Ruoli e permessi"
        description="Configura cosa può fare ogni ruolo del portale. I permessi sono verificati lato server su ogni pagina e azione."
      />

      <Alert tone="info" className="mb-5">
        Stai modificando i permessi come <strong className="text-white">{actor.globalName || actor.username}</strong>.
        Le modifiche al ruolo Founder sono protette: non è possibile rimuoverne i permessi.
      </Alert>

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {roles.map((role) => (
          <div key={role.id} className="glass rounded-xl p-3.5">
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-white">
              <Shield className="h-3.5 w-3.5 text-brand-400" /> {role.name}
            </p>
            <p className="mt-0.5 text-[10.5px] text-slate-500">
              {role.permissions.length} permessi · {role._count.users} utenti
            </p>
            {role.description && (
              <p className="mt-1.5 line-clamp-2 text-[10.5px] leading-relaxed text-slate-600">
                {role.description}
              </p>
            )}
            {role.isSystem && (
              <div className="mt-1.5">
                <Badge tone="neutral">ruolo di sistema</Badge>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="space-y-5">
        <RolesMatrix
          roles={roles.map((role) => ({
            id: role.id,
            key: role.key,
            name: role.name,
            description: role.description,
            isSystem: role.isSystem,
            discordRoleId: role.discordRoleId,
            userCount: role._count.users,
            permissionIds: role.permissions.map((item) => item.permissionId),
          }))}
          permissions={permissions.map((permission) => ({
            id: permission.id,
            key: permission.key,
            label: permission.label,
            group: permission.group,
          }))}
        />

        <DiscordRoleMapping
          roles={roles.map((role) => ({
            id: role.id,
            key: role.key,
            name: role.name,
            description: role.description,
            isSystem: role.isSystem,
            discordRoleId: role.discordRoleId,
            userCount: role._count.users,
            permissionIds: role.permissions.map((item) => item.permissionId),
          }))}
        />
      </div>
    </div>
  );
}
