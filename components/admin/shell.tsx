"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Bell,
  CalendarClock,
  ClipboardList,
  FileText,
  Globe,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { Avatar, Badge, Logo } from "@/components/ui/layout";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/actions/auth";

const NAV = [
  { href: "/admin", label: "Panoramica", icon: LayoutDashboard, permission: "dashboard.view" },
  { href: "/admin/utenti", label: "Utenti", icon: Users, permission: "users.view" },
  { href: "/admin/background", label: "Background", icon: FileText, permission: "backgrounds.view" },
  { href: "/admin/whitelist", label: "Whitelist", icon: ShieldCheck, permission: "whitelist.view" },
  { href: "/admin/candidature", label: "Candidature", icon: ClipboardList, permission: "applications.view" },
  { href: "/admin/bandi", label: "Bandi", icon: ListChecks, permission: "tenders.view" },
  { href: "/admin/appuntamenti", label: "Appuntamenti", icon: CalendarClock, permission: "appointments.view" },
  { href: "/admin/regolamento", label: "Regolamento", icon: ScrollText, permission: "regulations.manage" },
  { href: "/admin/ruoli", label: "Ruoli", icon: Shield, permission: "roles.manage" },
  { href: "/admin/notifiche", label: "Notifiche", icon: Bell, permission: "notifications.view" },
  { href: "/admin/log", label: "Registro", icon: SlidersHorizontal, permission: "logs.view" },
  { href: "/admin/impostazioni", label: "Impostazioni", icon: Settings, permission: "settings.manage" },
];

export function AdminShell({
  user,
  permissions,
  pendingCounts,
  children,
}: {
  user: {
    displayName: string;
    username: string;
    avatarUrl: string;
    roleNames: string[];
  };
  permissions: string[];
  pendingCounts: Partial<Record<string, number>>;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);

  const nav = NAV.filter((item) => permissions.includes(item.permission));

  const navList = (
    <nav className="space-y-0.5">
      {nav.map((item) => {
        const active =
          item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
        const count =
          item.href === "/admin/whitelist"
            ? pendingCounts.whitelist
            : item.href === "/admin/candidature"
              ? pendingCounts.applications
              : item.href === "/admin/background"
                ? pendingCounts.backgrounds
                : item.href === "/admin/appuntamenti"
                  ? pendingCounts.appointments
                  : undefined;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={cn(
              "group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition",
              active
                ? "border border-brand-500/25 bg-brand-500/[0.09] text-white"
                : "border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
            )}
          >
            <item.icon
              size={16}
              className={cn(active ? "text-brand-300" : "text-slate-500 group-hover:text-slate-400")}
            />
            <span className="flex-1">{item.label}</span>
            {count !== undefined && count > 0 && (
              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300">
                {count > 99 ? "99+" : count}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-ink-950">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[300px] bg-[radial-gradient(ellipse_at_top,rgba(22,72,150,.18),transparent_65%)]" />

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] flex-col border-r border-white/[0.06] bg-ink-950/85 px-3.5 py-5 backdrop-blur-xl lg:flex">
        <Link href="/" className="flex items-center gap-2 px-1">
          <Logo size="sm" />
          <Badge tone="brand">Admin</Badge>
        </Link>

        <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5">
          <div className="flex items-center gap-2.5">
            <Avatar src={user.avatarUrl} name={user.displayName} size={34} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold text-white">{user.displayName}</p>
              <p className="truncate text-[10.5px] text-slate-500">@{user.username}</p>
            </div>
          </div>
          <p className="mt-2 line-clamp-1 text-[10px] text-slate-500">
            {user.roleNames.join(" · ") || "Staff"}
          </p>
        </div>

        <div className="mt-4 flex-1 overflow-y-auto no-scrollbar">{navList}</div>

        <div className="mt-3 space-y-1 border-t border-white/[0.06] pt-3">
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12px] text-slate-500 transition hover:text-slate-200"
          >
            <LayoutDashboard size={15} /> Area personale
          </Link>
          <Link
            href="/"
            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12px] text-slate-500 transition hover:text-slate-200"
          >
            <Globe size={15} /> Sito pubblico
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12px] text-slate-500 transition hover:text-red-300"
            >
              <LogOut size={15} /> Esci
            </button>
          </form>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-white/[0.06] bg-ink-950/85 px-4 backdrop-blur-xl lg:hidden">
        <div className="flex items-center gap-2">
          <Link href="/admin">
            <Logo size="sm" />
          </Link>
          <Badge tone="brand">Admin</Badge>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-slate-300"
          aria-label="Apri menu"
        >
          <Menu className="h-4 w-4" />
        </button>
      </header>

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
            <div className="mt-4 flex-1 overflow-y-auto">{navList}</div>
          </div>
        </div>
      )}

      <div className="relative lg:pl-[260px]">
        <div className="sticky top-0 z-20 hidden border-b border-white/[0.06] bg-ink-950/75 px-6 py-3 backdrop-blur-xl lg:block">
          <form action="/admin/cerca" className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              name="q"
              defaultValue={pathname === "/admin/cerca" ? searchParams.get("q") ?? "" : ""}
              placeholder="Cerca utenti, candidature, riferimenti…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none focus:ring-2 focus:ring-brand-500/15"
            />
          </form>
        </div>
        <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8">{children}</div>
      </div>
    </div>
  );
}
