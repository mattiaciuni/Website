"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { logoutAction } from "@/app/login/actions";

type IconKey =
  | "dashboard"
  | "tickets"
  | "access"
  | "welcome"
  | "roles"
  | "streamers"
  | "modules"
  | "logs"
  | "staff"
  | "users"
  | "verify"
  | "whitelist"
  | "background"
  | "tenders"
  | "applications"
  | "factions"
  | "activities"
  | "appointments"
  | "counter"
  | "donations"
  | "channels"
  | "automation"
  | "hierarchy"
  | "permissions"
  | "assignments"
  | "notifications"
  | "sync"
  | "integration";

const stroke = {
  width: 14,
  height: 14,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
} as const;

const ICONS: Record<IconKey, React.ReactNode> = {
  dashboard: (
    <svg {...stroke}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  tickets: (
    <svg {...stroke}>
      <path d="M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z" />
    </svg>
  ),
  access: (
    <svg {...stroke}>
      <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  ),
  welcome: (
    <svg {...stroke}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-5 6-5s6 1.7 6 5" />
      <path d="M18 8v6M15 11h6" />
    </svg>
  ),
  roles: (
    <svg {...stroke}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="8.5" cy="11" r="2" />
      <path d="M5.5 16c.4-1.7 1.6-2.5 3-2.5s2.6.8 3 2.5M14 10h4M14 13h4" />
    </svg>
  ),
  streamers: (
    <svg {...stroke}>
      <path d="M4 5h16v11H4z" />
      <path d="M8 20h8M12 16v4" />
    </svg>
  ),
  modules: (
    <svg {...stroke}>
      <path d="M10 4h4v4h-4zM4 10h4v4H4zM16 10h4v4h-4zM10 16h4v4h-4z" />
    </svg>
  ),
  logs: (
    <svg {...stroke}>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 9h8M8 13h8M8 17h5" />
    </svg>
  ),
  staff: (
    <svg {...stroke}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19c0-3 2.7-4.7 6-4.7s6 1.7 6 4.7" />
      <circle cx="17.5" cy="9" r="2.3" />
      <path d="M15 19c0-2 1.2-3.4 3-3.4 1.4 0 2.5.8 2.8 2.2" />
    </svg>
  ),
  users: (
    <svg {...stroke}>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 19c0-3 2.7-4.7 6-4.7s6 1.7 6 4.7" />
      <path d="M16 7.5a2.6 2.6 0 0 1 0 5M18 19c0-1.8-.7-3-2-3.6" />
    </svg>
  ),
  verify: (
    <svg {...stroke}>
      <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z" />
      <path d="M8.5 12l2.3 2.3L16 10" />
    </svg>
  ),
  whitelist: (
    <svg {...stroke}>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 12h7M9 16h5M9 8h4" />
    </svg>
  ),
  background: (
    <svg {...stroke}>
      <path d="M4 6h16v12H4z" />
      <path d="M4 15l4-4 3 3 3-3 6 5" />
      <circle cx="9" cy="9.5" r="1.4" />
    </svg>
  ),
  tenders: (
    <svg {...stroke}>
      <path d="M6 3h12v18l-6-3-6 3z" />
      <path d="M9 8h6M9 12h6" />
    </svg>
  ),
  applications: (
    <svg {...stroke}>
      <path d="M7 3h7l5 5v13H7z" />
      <path d="M14 3v5h5M10 13h6M10 17h4" />
    </svg>
  ),
  factions: (
    <svg {...stroke}>
      <path d="M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z" />
      <path d="M9 12h6M12 9v6" />
    </svg>
  ),
  activities: (
    <svg {...stroke}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M8 15h4" />
    </svg>
  ),
  appointments: (
    <svg {...stroke}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </svg>
  ),
  counter: (
    <svg {...stroke}>
      <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
    </svg>
  ),
  donations: (
    <svg {...stroke}>
      <path d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.6-7 9-7 9z" />
    </svg>
  ),
  channels: (
    <svg {...stroke}>
      <path d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  ),
  automation: (
    <svg {...stroke}>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4" />
      <circle cx="12" cy="12" r="3.4" />
      <path d="M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
    </svg>
  ),
  hierarchy: (
    <svg {...stroke}>
      <rect x="9" y="3" width="6" height="5" rx="1" />
      <rect x="3" y="16" width="6" height="5" rx="1" />
      <rect x="15" y="16" width="6" height="5" rx="1" />
      <path d="M12 8v4M6 16v-4h12v4" />
    </svg>
  ),
  permissions: (
    <svg {...stroke}>
      <circle cx="8" cy="12" r="3.2" />
      <path d="M11.2 12H21M18 12v3M15 12v2" />
    </svg>
  ),
  assignments: (
    <svg {...stroke}>
      <path d="M4 6h10M4 12h16M4 18h10" />
      <circle cx="18" cy="6" r="2" />
    </svg>
  ),
  notifications: (
    <svg {...stroke}>
      <path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  ),
  sync: (
    <svg {...stroke}>
      <path d="M20 7a8 8 0 0 0-14-1M4 17a8 8 0 0 0 14 1" />
      <path d="M20 3v4h-4M4 21v-4h4" />
    </svg>
  ),
  integration: (
    <svg {...stroke}>
      <path d="M8 4v4M16 4v4" />
      <rect x="5" y="8" width="14" height="6" rx="2" />
      <path d="M9 14v3M15 14v3M7 21h10" />
    </svg>
  ),
};

export function Sidebar({
  groups,
  user,
}: {
  groups: { key: string; label: string; items: { href: string; label: string; icon: string }[] }[];
  user: { displayName: string; roleLabel: string; roleNames: string[] };
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.size > 0 ? `${pathname}?${searchParams.toString()}` : pathname;

  const isActive = (href: string): boolean => {
    if (href === current) return true;
    if (href.includes("?")) return false;
    return pathname === href;
  };

  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-name">Riverside RP</div>
        <div className="brand-sub">Management</div>
      </div>
      <nav className="nav">
        {groups.map((group) => (
          <div key={group.key} className="nav-group">
            <div className="nav-label">{group.label}</div>
            {group.items.map((item) => (
              <Link key={`${group.key}-${item.href}-${item.label}`} href={item.href} className={isActive(item.href) ? "active" : undefined}>
                {ICONS[item.icon as IconKey] ?? ICONS.dashboard}
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="who">
          <strong>{user.displayName}</strong>
          <span>{user.roleNames.length > 0 ? user.roleNames.join(" · ") : user.roleLabel}</span>
        </div>
        <form action={logoutAction}>
          <button type="submit" className="btn sm ghost" style={{ width: "100%" }}>
            Esci
          </button>
        </form>
      </div>
    </aside>
  );
}
