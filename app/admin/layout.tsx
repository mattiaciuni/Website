import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { discordAvatarUrl } from "@/lib/utils";
import { AdminShell } from "@/components/admin/shell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/admin");

  if (!user.isAdmin) {
    redirect("/dashboard");
  }

  const [whitelist, applications, backgrounds, appointments] = await Promise.all([
    prisma.whitelistApplication.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.tenderApplication.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.background.count({ where: { status: { in: ["SUBMITTED", "IN_REVIEW"] } } }),
    prisma.appointment.count({ where: { status: "PENDING" } }),
  ]);

  return (
    <AdminShell
      user={{
        displayName: user.globalName || user.username,
        username: user.username,
        avatarUrl: discordAvatarUrl(user),
        roleNames: user.roleNames,
      }}
      permissions={user.permissions}
      pendingCounts={{ whitelist, applications, backgrounds, appointments }}
    >
      {children}
    </AdminShell>
  );
}
