import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { cn, type StatusTone } from "@/lib/utils";

export { Badge } from "@/components/ui/badge";

/* ------------------------------------------------------------------ */
/* LOGO                                                                */
/* ------------------------------------------------------------------ */

export function Logo({
  size = "md",
  withText = true,
  className,
}: {
  size?: "sm" | "md" | "lg";
  withText?: boolean;
  className?: string;
}) {
  const box = size === "sm" ? "h-8 w-8 rounded-lg" : size === "lg" ? "h-12 w-12 rounded-2xl" : "h-10 w-10 rounded-xl";
  const title = size === "sm" ? "text-[15px]" : size === "lg" ? "text-xl" : "text-[17px]";

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "relative grid shrink-0 place-items-center overflow-hidden bg-gradient-to-br from-brand-400 via-brand-600 to-cyan-500 shadow-[0_8px_24px_-10px_rgba(47,141,255,.9)]",
          box
        )}
        aria-hidden
      >
        <svg viewBox="0 0 32 32" className="h-[70%] w-[70%]" fill="none">
          <path
            d="M9 24V8h7.4c3.6 0 5.9 2 5.9 5.2 0 2.2-1.1 3.8-2.9 4.6L23.6 24h-4.5l-3.4-5.4h-2.4V24H9Zm4.3-8.7h2.8c1.8 0 2.8-.8 2.8-2.1 0-1.4-1-2.1-2.8-2.1h-2.8v4.2Z"
            fill="#fff"
          />
          <path d="M5 27.2c3-1.6 5.2 1 8.2-.4 1.4-.6 2.4-1.6 3.6-1.6" stroke="#fff" strokeOpacity=".6" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </span>
      {withText && (
        <span className={cn("font-display font-semibold uppercase leading-none tracking-[0.14em] text-white", title)}>
          Riverside<span className="ml-1 text-brand-400">RP</span>
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* PAGE HEADER / BREADCRUMBS                                           */
/* ------------------------------------------------------------------ */

export type Crumb = { label: string; href?: string };

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-1 flex flex-wrap items-center gap-1 text-[12px] text-slate-500">
      {items.map((item, i) => (
        <span key={`${item.label}-${i}`} className="inline-flex items-center gap-1">
          {i > 0 && <ChevronRight className="h-3 w-3 text-slate-600" />}
          {item.href ? (
            <Link href={item.href} className="transition hover:text-slate-300">
              {item.label}
            </Link>
          ) : (
            <span className="text-slate-400">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  crumbs,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  crumbs?: Crumb[];
  eyebrow?: string;
}) {
  return (
    <div className="mb-7">
      {crumbs && <Breadcrumbs items={crumbs} />}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-brand-400">{eyebrow}</p>
          )}
          <h1 className="text-balance text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
          {description && (
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SECTION HEADING                                                     */
/* ------------------------------------------------------------------ */

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = "left",
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  align?: "left" | "center";
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4",
        align === "center" ? "items-center text-center" : "sm:flex-row sm:items-end sm:justify-between",
        className
      )}
    >
      <div className={cn("max-w-2xl", align === "center" && "mx-auto")}>
        {eyebrow && (
          <p className="mb-2 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-brand-400">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-400" />
            {eyebrow}
          </p>
        )}
        <h2 className="text-balance text-2xl font-semibold tracking-tight text-white sm:text-3xl">{title}</h2>
        {description && <p className="mt-2.5 text-[15px] leading-relaxed text-slate-400">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ALERTS                                                              */
/* ------------------------------------------------------------------ */

const alertTones: Record<string, { box: string; icon: LucideIcon; iconColor: string }> = {
  success: { box: "border-emerald-500/25 bg-emerald-500/[0.07]", icon: CheckCircle2, iconColor: "text-emerald-400" },
  danger: { box: "border-red-500/25 bg-red-500/[0.07]", icon: XCircle, iconColor: "text-red-400" },
  warning: { box: "border-amber-500/25 bg-amber-500/[0.07]", icon: AlertTriangle, iconColor: "text-amber-400" },
  info: { box: "border-brand-500/25 bg-brand-500/[0.07]", icon: Info, iconColor: "text-brand-300" },
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: "success" | "danger" | "warning" | "info";
  title?: string;
  children?: ReactNode;
  className?: string;
}) {
  const t = alertTones[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border p-4", t.box, className)}>
      <t.icon className={cn("mt-0.5 h-4.5 w-4.5 shrink-0", t.iconColor)} size={18} />
      <div className="min-w-0 text-[13px] leading-relaxed text-slate-300">
        {title && <p className="font-semibold text-white">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* STAT CARD                                                           */
/* ------------------------------------------------------------------ */

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "brand",
  className,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: LucideIcon;
  tone?: StatusTone;
  className?: string;
}) {
  const toneMap: Record<StatusTone, string> = {
    neutral: "text-slate-300 bg-slate-500/10 border-slate-500/20",
    info: "text-sky-300 bg-sky-500/10 border-sky-500/20",
    success: "text-emerald-300 bg-emerald-500/10 border-emerald-500/20",
    warning: "text-amber-300 bg-amber-500/10 border-amber-500/20",
    danger: "text-red-300 bg-red-500/10 border-red-500/20",
    brand: "text-brand-300 bg-brand-500/10 border-brand-500/20",
  };

  return (
    <div className={cn("glass rounded-2xl p-5", className)}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
        {Icon && (
          <span className={cn("grid h-9 w-9 place-items-center rounded-xl border", toneMap[tone])}>
            <Icon size={17} />
          </span>
        )}
      </div>
      <p className="mt-2 text-[26px] font-semibold leading-none tracking-tight text-white">{value}</p>
      {hint && <p className="mt-2 text-[12px] text-slate-500">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* EMPTY STATE                                                         */
/* ------------------------------------------------------------------ */

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-6 py-14 text-center", className)}>
      {Icon && (
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-400">
          <Icon size={22} />
        </span>
      )}
      <p className="text-sm font-semibold text-slate-200">{title}</p>
      {description && <p className="mt-1 max-w-md text-[13px] leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* PROGRESS                                                            */
/* ------------------------------------------------------------------ */

export function ProgressBar({
  value,
  label,
  className,
  tone = "brand",
}: {
  value: number;
  label?: string;
  className?: string;
  tone?: "brand" | "success" | "warning";
}) {
  const colors = {
    brand: "from-brand-500 to-cyan-400",
    success: "from-emerald-500 to-emerald-400",
    warning: "from-amber-500 to-orange-400",
  };
  return (
    <div className={className}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between text-[12px] text-slate-400">
          <span>{label}</span>
          <span className="font-semibold text-slate-300">{Math.round(value)}%</span>
        </div>
      )}
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={cn("h-full rounded-full bg-gradient-to-r transition-all duration-500", colors[tone])}
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AVATAR                                                              */
/* ------------------------------------------------------------------ */

export function Avatar({
  src,
  name,
  size = 40,
  className,
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/15 bg-ink-700 text-[12px] font-bold uppercase text-slate-300",
        className
      )}
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        name
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0])
          .join("")
      )}
    </span>
  );
}
