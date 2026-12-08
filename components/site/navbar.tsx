"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, LogOut, Menu, ShieldCheck, X } from "lucide-react";
import { Avatar, Logo } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/actions/auth";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/chi-siamo", label: "Chi siamo" },
  { href: "/bandi", label: "Bandi" },
  { href: "/regolamento", label: "Regolamento" },
  { href: "/contatti", label: "Contatti" },
];

export function Navbar({
  user,
}: {
  user: { username: string; displayName: string; avatarUrl: string; isAdmin: boolean } | null;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-ink-950/75 backdrop-blur-xl">
      <div className="container-page flex h-[68px] items-center justify-between gap-4">
        <Link href="/" onClick={() => setOpen(false)} aria-label="Riverside RP — Home">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {LINKS.map((link) => {
            const active =
              link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "relative rounded-lg px-3.5 py-2 text-[13px] font-medium transition",
                  active ? "text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-white"
                )}
              >
                {link.label}
                {active && (
                  <span className="absolute inset-x-3 -bottom-[1px] h-px bg-gradient-to-r from-transparent via-brand-400 to-transparent" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          {user ? (
            <>
              {user.isAdmin && (
                <Link href="/admin" className={buttonClass({ variant: "ghost", size: "sm" })}>
                  <ShieldCheck className="h-4 w-4" />
                  Admin
                </Link>
              )}
              <Link
                href="/dashboard"
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] py-1.5 pl-1.5 pr-3 transition hover:border-white/20 hover:bg-white/[0.07]"
              >
                <Avatar src={user.avatarUrl} name={user.displayName} size={28} />
                <span className="max-w-[130px] truncate text-[13px] font-medium text-slate-200">
                  {user.displayName}
                </span>
                <LayoutDashboard className="h-3.5 w-3.5 text-slate-500" />
              </Link>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className={buttonClass({ variant: "ghost", size: "icon", className: "text-slate-500" })}
                  aria-label="Esci"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
                Accedi
              </Link>
              <Link href="/login?next=/dashboard/whitelist" className={buttonClass({ size: "sm" })}>
                Richiedi whitelist
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 text-slate-300 lg:hidden"
          onClick={() => setOpen((v) => !v)}
          aria-label="Apri menu"
          aria-expanded={open}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-white/[0.06] bg-ink-950/95 backdrop-blur-xl lg:hidden">
          <div className="container-page space-y-1 py-4">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "block rounded-lg px-3 py-2.5 text-sm",
                  pathname === link.href ? "bg-white/[0.06] text-white" : "text-slate-400"
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="divider my-3" />
            {user ? (
              <>
                <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <Avatar src={user.avatarUrl} name={user.displayName} size={38} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">{user.displayName}</p>
                    <p className="truncate text-[12px] text-slate-500">@{user.username}</p>
                  </div>
                </div>
                <Link
                  href="/dashboard"
                  onClick={() => setOpen(false)}
                  className={buttonClass({ variant: "secondary", className: "mt-2 w-full" })}
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard
                </Link>
                {user.isAdmin && (
                  <Link
                    href="/admin"
                    onClick={() => setOpen(false)}
                    className={buttonClass({ variant: "outline", className: "mt-2 w-full" })}
                  >
                    <ShieldCheck className="h-4 w-4" />
                    Pannello admin
                  </Link>
                )}
                <form action={logoutAction} className="mt-2">
                  <button type="submit" className={buttonClass({ variant: "ghost", className: "w-full" })}>
                    <LogOut className="h-4 w-4" />
                    Esci
                  </button>
                </form>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className={buttonClass({ variant: "discord", className: "w-full" })}
                >
                  Accedi con Discord
                </Link>
                <Link
                  href="/bandi"
                  onClick={() => setOpen(false)}
                  className={buttonClass({ variant: "secondary", className: "mt-2 w-full" })}
                >
                  Scopri i bandi
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
