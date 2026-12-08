"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CalendarClock,
  ClipboardList,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { Avatar, Badge, Logo } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { cn, humanStatus, statusTone } from "@/lib/utils";
import { logoutAction } from "@/app/actions/auth";

const NAV = [
  { href: "/dashboard", label: "Panoramica", icon: LayoutDashboard },
  { href: "/dashboard/profilo", label: "Profilo", icon: UserRound },
  { href: "/dashboard/background", label: "Background", icon: FileText },
  { href: "/dashboard/whitelist", label: "Whitelist", icon: ShieldCheck },
  { href: "/dashboard/candidature", label: "Candidature", icon: ClipboardList },
  { href: "/dashboard/appuntamenti", label: "Appuntamenti", icon: CalendarClock },
  { href: "/dashboard/notifiche", label: "Notifiche", icon: Bell },
  { href: "/dashboard/impostazioni", label: "Impostazioni", icon: Settings },
];

export function DashboardShell({
  user,
  unreadCount,
  children,
}: {
  user: {
    username: string;
    displayName: string;
    avatarUrl: string;
    verificationStatus: string;
    roleNames: string[];
    isAdmin: boolean;
  };
  unreadCount: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const nav = (
    <nav className="space-y-1">
      {NAV.map((item) => {
        const active =
          item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition",
              active
                ? "border border-brand-500/25 bg-brand-500/[0.09] text-white"
                : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
            )}
          >
            <item.icon
              size={17}
              className={cn(active ? "text-brand-300" : "text-slate-500 group-hover:text-slate-400")}
            />
            <span className="flex-1">{item.label}</span>
            {item.href === "/dashboard/notifiche" && unreadCount > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  const profileCard = (
    <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-3">
      <div className="flex items-center gap-2.5">
        <Avatar src={user.avatarUrl} name={user.displayName} size={38} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12.5px] font-semibold text-white">{user.displayName}</p>
          <p className="truncate text-[11px] text-slate-500">@{user.username}</p>
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Badge tone={statusTone(user.verificationStatus)} dot>
          {humanStatus(user.verificationStatus)}
        </Badge>
        {user.roleNames.slice(0, 2).map((role) => (
          <Badge key={role} tone="neutral">
            {role}
          </Badge>
        ))}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ink-950">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[340px] bg-[radial-gradient(ellipse_at_top,rgba(22,72,150,.22),transparent_65%)]" />

      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-white/[0.06] bg-ink-950/80 px-4 py-5 backdrop-blur-xl lg:flex">
        <Link href="/" className="px-1">
          <Logo size="sm" />
        </Link>
        <div className="mt-5">{profileCard}</div>
        <div className="mt-5 flex-1 overflow-y-auto no-scrollbar">{nav}</div>
        <div className="mt-4 space-y-2 border-t border-white/[0.06] pt-4">
          {user.isAdmin && (
            <Link
              href="/admin"
              className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-[12.5px] font-medium text-slate-300 transition hover:border-brand-500/30 hover:text-white"
            >
              <ShieldCheck size={16} className="text-brand-400" /> Pannello admin
            </Link>
          )}
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] text-slate-500 transition hover:text-slate-200"
          >
            <Globe size={16} /> Torna al sito
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] text-slate-500 transition hover:text-red-300"
            >
              <LogOut size={16} /> Esci
            </button>
          </form>
        </div>
      </aside>

      {/* Topbar mobile */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-white/[0.06] bg-ink-950/85 px-4 backdrop-blur-xl lg:hidden">
        <Link href="/dashboard">
          <Logo size="sm" />
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/notifiche"
            className="relative grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-400"
            aria-label="Notifiche"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-500 px-1 text-[9px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300"
            aria-label="Apri menu"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Drawer mobile */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setOpen(false)}
            aria-hidden
          />
          <div className="absolute inset-y-0 left-0 flex w-[300px] max-w-[85vw] flex-col border-r border-white/10 bg-ink-900 px-4 py-5">
            <div className="flex items-center justify-between">
              <Logo size="sm" />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-400"
                aria-label="Chiudi menu"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5">{profileCard}</div>
            <div className="mt-5 flex-1 overflow-y-auto">{nav}</div>
            <div className="space-y-2 border-t border-white/[0.06] pt-4">
              {user.isAdmin && (
                <Link
                  href="/admin"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 rounded-xl border border-white/[0.07] px-3 py-2.5 text-[12.5px] text-slate-300"
                >
                  <ShieldCheck size={16} className="text-brand-400" /> Pannello admin
                </Link>
              )}
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[12.5px] text-slate-500"
                >
                  <LogOut size={16} /> Esci
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      <div className="relative lg:pl-[264px]">
        <div className="mx-auto w-full max-w-[1200px] px-4 py-7 sm:px-7 lg:py-9">{children}</div>
      </div>
    </div>
  );
}
