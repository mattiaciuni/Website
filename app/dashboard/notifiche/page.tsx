import { Bell } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/ui/layout";
import { NotificationsList } from "@/components/dashboard/notifications-list";

export default async function NotificationsPage() {
  const user = await requireUser("/dashboard/notifiche");
  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 150,
  });

  const unread = notifications.filter((n) => !n.readAt).length;

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Notifiche"
        description={
          unread > 0
            ? `Hai ${unread} notifiche non lette.`
            : "Qui trovi tutti gli aggiornamenti del tuo account."
        }
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Notifiche" }]}
        actions={
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
            <Bell className="h-5 w-5" />
          </span>
        }
      />
      <NotificationsList notifications={notifications} />
    </div>
  );
}
