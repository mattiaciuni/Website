import { requireUser } from "@/lib/auth";
import { hasPermission, NAV_GROUPS, ROLE_LABELS } from "@/lib/permissions";
import { ManagementShell } from "@/components/management-shell";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const groups = NAV_GROUPS.map((group) => ({
    key: group.key,
    label: ({ dashboard: "Workspace", community: "Utenti e whitelist", roleplay: "Operazioni RP", discord: "Discord" } as Record<string, string>)[group.key] ?? group.label,
    items: group.items
      .filter((item) => !item.permission || hasPermission(user.permissions, item.permission))
      .map((item) => ({ href: item.href, label: item.href === "/admin" ? "Overview" : item.href === "/admin/logs?type=SYSTEM" ? "Eventi di sistema" : item.label, icon: item.icon ?? group.key })),
  })).filter((group) => group.items.length > 0);
  if (hasPermission(user.permissions, "hub.configure")) {
    groups.find((group) => group.key === "discord")?.items.push({ href: "/admin/hub#panel-studio", label: "Panel Studio", icon: "configuration" });
  }
  const guild = hasPermission(user.permissions, "admin.integrations.manage")
    ? await db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" }, select: { lastHeartbeat: true } })
    : null;

  return (
    <ManagementShell
        groups={groups}
        heartbeat={guild?.lastHeartbeat ? formatDateTime(guild.lastHeartbeat) : null}
        profileKey={user.id}
        user={{
          displayName: user.displayName,
          roleLabel: ROLE_LABELS[user.role],
          roleNames: user.managementRoles.map((role) => role.name),
        }}
    >
      {children}
    </ManagementShell>
  );
}
