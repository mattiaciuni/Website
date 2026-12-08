"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Activity, ArrowLeftRight, Bell, ChevronRight, CircleCheck, ClipboardList, FileText, GitBranch, House,
  KeyRound, LayoutGrid, LogOut, Menu, Monitor, Moon, PanelLeft, Search, Settings2, Shield, Star, Sun, Ticket, Users, X,
} from "lucide-react";
import { logoutAction } from "@/app/login/actions";

export type ManagementItem = { href: string; label: string; icon: string };
export type ManagementGroup = { key: string; label: string; items: ManagementItem[] };
type Theme = "system" | "dark" | "light";

const icons = {
  dashboard: LayoutGrid, tickets: Ticket, verify: CircleCheck, whitelist: ClipboardList, users: Users,
  logs: FileText, roles: Shield, staff: Users, permissions: KeyRound, modules: LayoutGrid, notifications: Bell,
  integration: Activity, sync: ArrowLeftRight, configuration: Settings2, hierarchy: GitBranch,
};
const themes = [{ key: "system", label: "Sistema", icon: Monitor }, { key: "dark", label: "Scuro", icon: Moon }, { key: "light", label: "Chiaro", icon: Sun }] as const;
const CommandPalette = lazy(() => import("./command-palette"));

function storedList(key: string) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(saved)) return saved.filter((item): item is string => typeof item === "string");
  } catch {}
  return [];
}

function store(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}

function matchItem(item: ManagementItem, pathname: string, query: URLSearchParams) {
  const [path, search] = item.href.split("?");
  if (path === "/admin" ? pathname !== path : pathname !== path && !pathname.startsWith(`${path}/`)) return -1;
  const params = [...new URLSearchParams(search)];
  if (!params.every(([key, value]) => query.get(key) === value)) return -1;
  return path.length * 10 + params.length + Number(item.href.includes("#") ? -1 : 0);
}

function Account({ user }: { user: { displayName: string; roleLabel: string; roleNames: string[] } }) {
  const initials = user.displayName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <details className="menu-popover" onKeyDown={(event) => {
    if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
  }}>
    <summary aria-label="Menu account" title="Account">
      <span className="avatar-initials" aria-hidden="true">{initials || "R"}</span>
      <span className="account-copy">{user.displayName}</span>
    </summary>
    <div className="menu-content">
      <div className="menu-heading">{user.displayName} · {user.roleLabel}</div>
      {user.roleNames.length ? <div className="menu-heading">{user.roleNames.join(", ")}</div> : null}
      <Link href="/profilo" className="btn ghost">Il mio profilo</Link>
      <form action={logoutAction}><button className="btn ghost"><LogOut size={14} /> Esci</button></form>
    </div>
  </details>;
}

export function ManagementShell({ children, groups, user, heartbeat, profileKey }: {
  children: ReactNode;
  groups: ManagementGroup[];
  user: { displayName: string; roleLabel: string; roleNames: string[] };
  heartbeat: string | null;
  profileKey: string;
}) {
  const pathname = usePathname();
  const query = useSearchParams();
  const queryString = query.toString();
  const items = groups.flatMap((group) => group.items);
  const active = items.reduce<ManagementItem | null>((best, item) =>
    matchItem(item, pathname, query) > (best ? matchItem(best, pathname, query) : -1) ? item : best, null);
  const group = groups.find((entry) => entry.items.includes(active!));
  const route = queryString ? `${pathname}?${queryString}` : pathname;
  const mobile = useRef<HTMLDialogElement>(null);
  const [compact, setCompact] = useState(false);
  const [palette, setPalette] = useState(false);
  const [theme, setTheme] = useState<Theme>("system");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>([]);
  const favoriteKey = `riverside.favorites.${profileKey}`;
  const recentKey = `riverside.recent.${profileKey}`;

  useEffect(() => {
    try {
      setCompact(localStorage.getItem("riverside.compact") === "true");
      const selected = localStorage.getItem("riverside.theme");
      if (selected === "light" || selected === "dark") setTheme(selected);
    } catch {}
    setFavorites(storedList(favoriteKey));
  }, [favoriteKey]);

  useEffect(() => {
    const current = active?.href;
    const previous = storedList(recentKey);
    const next = current ? [current, ...previous.filter((href) => href !== current)].slice(0, 8) : previous;
    store(recentKey, JSON.stringify(next));
    setRecent(next);
    mobile.current?.close();
    setPalette(false);
  }, [route, active?.href, recentKey]);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: light)");
    function update() { document.documentElement.dataset.riversideTheme = theme === "system" ? (media.matches ? "light" : "dark") : theme; }
    // The document bootstrap already applies the persisted preference before hydration.
    if (theme === "system") {
      try {
        const saved = localStorage.getItem("riverside.theme");
        if (saved === "dark" || saved === "light") return;
      } catch {}
    }
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        mobile.current?.close();
        setPalette((open) => !open);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  function chooseTheme(next: Theme) { store("riverside.theme", next); setTheme(next); }
  function toggleFavorite() {
    if (!active) return;
    const next = favorites.includes(active.href) ? favorites.filter((href) => href !== active.href) : [...favorites, active.href];
    store(favoriteKey, JSON.stringify(next));
    setFavorites(next);
  }
  function navLink(item: ManagementItem, key = item.href) {
    const Icon = icons[item.icon as keyof typeof icons] ?? Settings2;
    return <Link key={key} href={item.href} title={item.label} aria-label={item.label}
      aria-current={active === item ? "page" : undefined} onClick={() => mobile.current?.close()}>
      <Icon size={16} aria-hidden="true" /><span>{item.label}</span>
    </Link>;
  }
  const favoriteItems = favorites.flatMap((href) => items.find((item) => item.href === href) ?? []);
  const recentItems = recent.flatMap((href) => items.find((item) => item.href === href) ?? []);
  const isFavorite = Boolean(active && favorites.includes(active.href));
  const ThemeIcon = themes.find((entry) => entry.key === theme)!.icon;
  const navigation = <>
    <Link href="/admin" className="workspace" aria-label="Riverside Management" onClick={() => mobile.current?.close()}>
      <span className="workspace-mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 18V6h6a3 3 0 0 1 0 6H7m5 0 5 6" />
          <path d="M3 21h18" opacity=".5" />
        </svg>
      </span>
      <span className="workspace-name"><strong>Riverside</strong><small>{user.roleLabel}</small></span>
    </Link>
    <button className="btn workspace-search" onClick={() => { mobile.current?.close(); setPalette(true); }}><Search size={15} /> Cerca <kbd>Ctrl K</kbd></button>
    <nav className="workspace-nav" aria-label="Navigazione workspace">
      <div className="expanded-nav">
        {favoriteItems.length ? <details open><summary>Preferiti <Star size={13} /></summary>{favoriteItems.map((item) => navLink(item))}</details> : null}
        {groups.map((entry) => <details key={`${entry.key}:${entry.key === group?.key}`} open={entry.key === group?.key || entry.key === "dashboard" || undefined}>
          <summary>{entry.label}<ChevronRight size={14} className="nav-chevron" /></summary>
          {entry.items.map((item) => navLink(item))}
        </details>)}
      </div>
      <div className="compact-nav">{groups.map((entry) => navLink(entry.key === group?.key && active ? active : entry.items[0], entry.key))}</div>
    </nav>
    <div className="workspace-account"><Account user={user} /></div>
  </>;

  return <div className="management" data-compact={compact}>
    <a className="btn primary skip-content" href="#management-content">Salta al contenuto</a>
    <aside className="management-sidebar">{navigation}</aside>
    <dialog ref={mobile} className="ui-dialog mobile-sidebar" aria-label="Navigazione Riverside">
      <div className="ui-dialog-header"><h2>Workspace</h2><button className="btn ghost icon-button" aria-label="Chiudi navigazione" onClick={() => mobile.current?.close()}><X size={16} /></button></div>
      {navigation}
    </dialog>
    <div className="management-body">
      <header className="management-topbar">
        <div className="shell-tools">
          <button className="btn ghost icon-button desktop-nav-toggle" aria-label={compact ? "Espandi sidebar" : "Riduci sidebar"} aria-pressed={compact}
            onClick={() => { store("riverside.compact", String(!compact)); setCompact(!compact); }}><PanelLeft size={17} /></button>
          <button className="btn ghost icon-button mobile-nav-toggle" aria-label="Apri navigazione" onClick={() => mobile.current?.showModal()}><Menu size={17} /></button>
          <nav className="breadcrumbs" aria-label="Percorso">
            <Link href="/admin" aria-label="Overview"><House size={15} /></Link><ChevronRight size={13} />
            {group && group.key !== "dashboard" ? <span className="crumb-group">{group.label}</span> : null}
            {group && group.key !== "dashboard" ? <ChevronRight className="crumb-group" size={13} /> : null}
            <span aria-current="page">{active?.label ?? "Riverside Management"}</span>
          </nav>
        </div>
        <div className="shell-tools">
          {active ? <button className="btn ghost icon-button favorite-toggle" aria-label={isFavorite ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"}
            title={isFavorite ? "Rimuovi dai preferiti" : "Aggiungi ai preferiti"} aria-pressed={isFavorite} onClick={toggleFavorite}><Star size={15} fill={isFavorite ? "currentColor" : "none"} /></button> : null}
          <button className="btn search-trigger" aria-label="Ricerca globale" onClick={() => setPalette(true)}><Search size={15} /><span>Cerca</span><kbd>Ctrl K</kbd></button>
          {heartbeat ? <Link className="btn ghost icon-button" href="/admin/integrations" aria-label="Stato servizi" title={`Ultimo heartbeat Discord: ${heartbeat}`}><Activity size={16} /></Link> : null}
          <Link className="btn ghost icon-button" href="/admin/hub#notifiche" aria-label="Notifiche Riverside" title="Notifiche Riverside"><Bell size={16} /></Link>
          <details className="menu-popover" onKeyDown={(event) => {
            if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); }
          }}>
            <summary aria-label="Tema" title="Tema"><ThemeIcon size={16} /></summary>
            <div className="menu-content">
              {themes.map(({ key, label, icon: Icon }) => <button key={key} className="btn ghost" aria-pressed={theme === key} onClick={(event) => {
                chooseTheme(key);
                const menu = event.currentTarget.closest("details")!;
                menu.open = false;
                menu.querySelector("summary")?.focus();
              }}><Icon size={15} /> {label}</button>)}
            </div>
          </details>
          <Account user={user} />
        </div>
      </header>
      <main className="management-main" id="management-content" tabIndex={-1}>{children}</main>
    </div>
    {palette ? <Suspense fallback={null}><CommandPalette groups={groups} recent={recentItems} close={() => setPalette(false)} chooseTheme={chooseTheme} /></Suspense> : null}
  </div>;
}
