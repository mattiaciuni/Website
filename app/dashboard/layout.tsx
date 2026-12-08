import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { discordAvatarUrl } from "@/lib/utils";
import { DashboardShell } from "@/components/dashboard/shell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, readAt: null },
  });

  return (
    <DashboardShell
      user={{
        username: user.username,
        displayName: user.globalName || user.username,
        avatarUrl: discordAvatarUrl(user),
        verificationStatus: user.verificationStatus,
        roleNames: user.roleNames,
        isAdmin: user.isAdmin,
      }}
      unreadCount={unreadCount}
    >
      {children}
    </DashboardShell>
  );
}
