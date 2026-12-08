import Link from "next/link";
import { cloneElement, isValidElement, useId, type ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="header-actions">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  tight,
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  tight?: boolean;
}) {
  return (
    <section className="card">
      {title ? (
        <div className="card-head">
          <div>
            <h2>{title}</h2>
            {description ? <p>{description}</p> : null}
          </div>
          {actions ? <div className="row">{actions}</div> : null}
        </div>
      ) : null}
      <div className={tight ? "card-body tight" : "card-body"}>{children}</div>
    </section>
  );
}

export function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: ReactNode;
  note?: string;
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note ? <div className="stat-note">{note}</div> : null}
    </div>
  );
}

export type Tone = "ok" | "warn" | "danger" | "accent" | "neutral";

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${tone === "neutral" ? "" : tone}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Field({
  label,
  hint,
  children,
  span,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  span?: boolean;
}) {
  const identifier = useId();
  const control = isValidElement<{ id?: string; "aria-describedby"?: string }>(children) &&
    typeof children.type === "string" && ["input", "select", "textarea"].includes(children.type) ? children : null;
  const id = control?.props.id ?? identifier;
  return (
    <div className={span ? "field span-2" : "field"}>
      {control ? <label htmlFor={id}>{label}</label> : <span className="field-label">{label}</span>}
      {control ? cloneElement(control, {
        id,
        "aria-describedby": [control.props["aria-describedby"], hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined,
      }) : children}
      {hint ? <span className="hint" id={`${id}-hint`}>{hint}</span> : null}
    </div>
  );
}

export function PageTabs({ label, items }: { label: string; items: { href: string; label: ReactNode; active?: boolean }[] }) {
  return <nav className="tabs" aria-label={label}>{items.map((item) =>
    <Link href={item.href} key={item.href} aria-current={item.active ? "page" : undefined}>{item.label}</Link>
  )}</nav>;
}

export function RegistryPagination({ page, pages, total, href }: { page: number; pages: number; total: number; href: (page: number) => string }) {
  return <nav className="registry-pagination" aria-label="Paginazione">
    <span className="muted small">{total.toLocaleString("it-IT")} risultati · Pagina {page} di {pages}</span>
    <div className="row">
      {page > 1 ? <Link className="btn sm" href={href(page - 1)}>Precedente</Link> : null}
      {page < pages ? <Link className="btn sm" href={href(page + 1)}>Successiva</Link> : null}
    </div>
  </nav>;
}

export function Notice({
  tone,
  children,
}: {
  tone?: "warn" | "danger";
  children: ReactNode;
}) {
  return <div className={`notice ${tone ?? ""}`}>{children}</div>;
}
