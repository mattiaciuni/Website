"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarClock,
  CheckCheck,
  CircleDot,
  FileText,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { cn, timeAgo } from "@/lib/utils";
import { Alert, Badge, EmptyState } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import {
  clearReadNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/app/actions/notifications";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
};

function iconFor(type: string) {
  if (type.startsWith("appointment")) return CalendarClock;
  if (type.startsWith("whitelist")) return ShieldCheck;
  if (type.startsWith("background") || type.startsWith("tender")) return FileText;
  return Bell;
}

export function NotificationsList({ notifications }: { notifications: NotificationItem[] }) {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const visible = filter === "unread" ? notifications.filter((n) => !n.readAt) : notifications;
  const unread = notifications.filter((n) => !n.readAt).length;

  function run(action: () => Promise<{ ok: boolean }>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError("Operazione non riuscita. Riprova.");
      } catch {
        setError("Operazione non riuscita. Riprova.");
      }
    });
  }

  return (
    <div>
      <div className="glass mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3.5">
        <div className="flex items-center gap-1 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1">
          {(
            [
              { key: "all", label: `Tutte (${notifications.length})` },
              { key: "unread", label: `Non lette (${unread})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-[12px] font-medium transition",
                filter === tab.key
                  ? "bg-brand-500/15 text-brand-200"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={isPending || unread === 0}
            onClick={() => run(markAllNotificationsRead)}
          >
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCheck className="h-3.5 w-3.5" />}
            Segna tutte come lette
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isPending || notifications.length === 0}
            onClick={() => run(clearReadNotifications)}
          >
            <Trash2 className="h-3.5 w-3.5" /> Elimina lette
          </Button>
        </div>
      </div>

      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}

      {visible.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={filter === "unread" ? "Nessuna notifica non letta" : "Nessuna notifica"}
          description="Qui troverai gli aggiornamenti su whitelist, background, candidature e appuntamenti."
        />
      ) : (
        <ul className="space-y-2.5">
          {visible.map((notification) => {
            const Icon = iconFor(notification.type);
            return (
              <li
                key={notification.id}
                className={cn(
                  "group relative rounded-2xl border p-4 transition",
                  notification.readAt
                    ? "border-white/[0.06] bg-white/[0.015]"
                    : "border-brand-500/20 bg-brand-500/[0.04]"
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
                      notification.readAt
                        ? "bg-white/[0.04] text-slate-400"
                        : "bg-brand-500/15 text-brand-300"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13px] font-semibold text-white">{notification.title}</p>
                      {!notification.readAt && (
                        <Badge tone="brand">
                          <CircleDot className="mr-1 h-2.5 w-2.5" /> nuova
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-400">
                      {notification.body}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[10.5px] text-slate-600">
                      <span>{timeAgo(notification.createdAt)}</span>
                      {notification.link && (
                        <Link
                          href={notification.link}
                          className="inline-flex items-center gap-1 font-medium text-brand-400 hover:text-brand-300"
                        >
                          Apri dettaglio
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!notification.readAt && (
                      <button
                        type="button"
                        title="Segna come letta"
                        disabled={isPending}
                        onClick={() => run(() => markNotificationRead(notification.id))}
                        className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-emerald-300"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Elimina notifica"
                      disabled={isPending}
                      onClick={() => run(() => deleteNotification(notification.id))}
                      className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-red-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
