import Link from "next/link";
import { ArrowDownUp, Plus, SlidersHorizontal } from "lucide-react";
import { WhitelistStatus, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, PageTabs, RegistryPagination, Stat } from "@/components/ui";
import { CopyableId, DialogTrigger, SubmitButton } from "@/components/registry-controls";
import { formatDateTime } from "@/lib/format";
import { WHITELIST_STATUS_LABELS } from "@/server/whitelist";
import { createMemberAction } from "./actions";

export const dynamic = "force-dynamic";
const route = "/admin/users";
const pageSize = 40;
const whitelistStatuses = Object.values(WhitelistStatus);
const sorts = {
  recent: { createdAt: "desc" },
  name: { discordUsername: { sort: "asc", nulls: "last" } },
  activity: { lastSeenAt: { sort: "desc", nulls: "last" } },
} satisfies Record<string, Prisma.MemberOrderByWithRelationInput>;

type Filters = { q?: string; verification?: string; whitelist?: string; management?: string; role?: string; access?: string; sort?: string; page?: string; density?: string; columns?: string };
const optionalColumns = { discord: "Discord ID", ic: "Nome IC", roles: "Ruoli gestionali", access: "Ultimo accesso" };
const validColumns = Object.keys(optionalColumns);

function NewMember() {
  return <DialogTrigger title="Nuovo utente" label={<><Plus size={16} /> Nuovo utente</>} className="btn primary">
    <form action={createMemberAction} className="form-grid">
      <Field label="Discord ID"><input type="text" name="discordId" required /></Field>
      <Field label="Username Discord"><input type="text" name="discordUsername" /></Field>
      <Field label="Nome IC"><input type="text" name="icFirstName" /></Field>
      <Field label="Cognome IC"><input type="text" name="icLastName" /></Field>
      <Field label="Steam Hex"><input type="text" name="steamHex" /></Field>
      <Field label="Steam ID"><input type="text" name="steamId" /></Field>
      <div className="form-actions span-2"><SubmitButton>Crea profilo</SubmitButton></div>
    </form>
  </DialogTrigger>;
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const user = await requireUser("site.users.view");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const whitelist = whitelistStatuses.find((status) => status === params.whitelist);
  const ver = params.verification === "VERIFIED" ? "VERIFIED" : params.verification ? "PENDING" : "";
  const days = params.access === "7" ? 7 : params.access === "30" ? 30 : null;
  const sort = Object.keys(sorts).find((key) => key === params.sort) as keyof typeof sorts | undefined;
  const compact = params.density === "compact";
  const hidden = new Set((typeof params.columns === "string" ? params.columns : "").split(",").filter((key) => validColumns.includes(key)));
  const where: Prisma.MemberWhereInput = {};
  if (q) {
    const contains = { contains: q, mode: "insensitive" as const };
    where.OR = [{ discordUsername: contains }, { discordId: contains }, { icFirstName: contains }, { icLastName: contains }, { steamHex: contains }, { steamId: contains }];
  }
  if (ver) where.verificationStatus = ver === "VERIFIED" ? "VERIFIED" : "NONE";
  if (whitelist) where.whitelistStatus = whitelist;
  if (params.management === "1" || typeof params.role === "string" && params.role) where.assignments = { some: { active: true, roleId: params.role || undefined } };
  if (days) where.lastSeenAt = { gte: new Date(Date.now() - days * 86_400_000) };
  if (params.access === "never") where.lastSeenAt = null;
  const by = sorts[sort ?? "recent"];
  const [results, total, verified, whitelisted, roles] = await Promise.all([
    db.member.count({ where }), db.member.count(), db.member.count({ where: { verificationStatus: "VERIFIED" } }),
    db.member.count({ where: { whitelistStatus: "APPROVED" } }),
    db.managementRole.findMany({ where: { assignments: { some: { active: true } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const pages = Math.max(1, Math.ceil(results / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const members = await db.member.findMany({
    where, orderBy: [by, { id: "asc" }], take: pageSize, skip: (page - 1) * pageSize,
    select: {
      id: true, discordId: true, discordUsername: true, discordAvatar: true, panelUserId: true,
      icFirstName: true, icLastName: true, verificationStatus: true, whitelistStatus: true, lastSeenAt: true,
      assignments: { where: { active: true }, select: { role: { select: { name: true } } } },
    },
  });
  const filters = { q, verification: ver, whitelist: whitelist ?? "", management: params.management ?? "", role: params.role ?? "", access: params.access ?? "" };
  function href(changes: Partial<Filters> = {}) {
    const values = { ...filters, sort: sort ?? "", columns: [...hidden].join(","), density: compact ? "compact" : "", ...changes };
    const query = new URLSearchParams(Object.entries(values).filter((entry): entry is [string, string] => typeof entry[1] === "string" && Boolean(entry[1])));
    return query.size ? `${route}?${query}` : route;
  }
  const filterLabels = {
    q, verification: ver === "VERIFIED" ? "Verificati" : ver ? "Non verificati" : "",
    whitelist: whitelist ? WHITELIST_STATUS_LABELS[whitelist] : "",
    management: params.management === "1" ? "Responsabili" : "",
    role: roles.find((role) => role.id === params.role)?.name,
    access: days ? `Ultimi ${days} giorni` : params.access === "never" ? "Mai attivi" : "",
  };
  const reset = { q: "", verification: "", whitelist: "", management: "", role: "", access: "" };
  return <>
    <PageHeader title="Utenti" description="Gestisci gli account e i profili Riverside."
      actions={hasPermission(user.permissions, "site.users.edit") ? <NewMember /> : null} />
    <div className="stats-strip">
      <Stat label="Profili" value={total} /><Stat label="Verificati" value={verified} />
      <Stat label="Whitelist approvate" value={whitelisted} /><Stat label="Risultati correnti" value={results} />
    </div>
    <PageTabs label="Viste utenti" items={[
      { href: href(reset), label: "Tutti", active: !ver && !whitelist && !params.management && !params.role },
      { href: href({ ...reset, verification: "PENDING" }), label: "Non verificati", active: ver === "PENDING" },
      { href: href({ ...reset, whitelist: "PENDING" }), label: "Whitelist in attesa", active: whitelist === "PENDING" },
      { href: href({ ...reset, whitelist: "APPROVED" }), label: "Whitelist approvate", active: whitelist === "APPROVED" },
      { href: href({ ...reset, management: "1" }), label: "Responsabili", active: params.management === "1" },
    ]} />
    <form action={route} className="registry-toolbar">
      <input type="hidden" name="columns" value={[...hidden].join(",")} />
      <input type="hidden" name="density" value={compact ? "compact" : ""} />
      <input type="hidden" name="management" value={params.management ?? ""} />
      <Field label="Ricerca"><input name="q" type="search" defaultValue={q} placeholder="Username, Discord ID, Steam o nome IC" /></Field>
      <Field label="Verifica">
        <select name="verification" defaultValue={ver}><option value="">Tutti</option><option value="VERIFIED">Verificati</option><option value="PENDING">Non verificati</option></select>
      </Field>
      <Field label="Whitelist">
        <select name="whitelist" defaultValue={whitelist ?? ""}><option value="">Tutti gli stati</option>{whitelistStatuses.map((status) => <option key={status} value={status}>{WHITELIST_STATUS_LABELS[status] ?? status}</option>)}</select>
      </Field>
      <details className="menu-popover filter-menu">
        <summary className="btn"><SlidersHorizontal size={15} /> Filtri avanzati</summary>
        <div className="menu-content filter-content form-grid">
          <Field label="Ruolo gestionale" span><select name="role" defaultValue={params.role ?? ""}><option value="">Tutti</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></Field>
          <Field label="Ultimo accesso" span><select name="access" defaultValue={params.access ?? ""}><option value="">Qualsiasi data</option><option value="7">Ultimi 7 giorni</option><option value="30">Ultimi 30 giorni</option><option value="never">Mai</option></select></Field>
          <button type="submit" className="btn primary span-2">Applica filtri</button>
        </div>
      </details>
      <Field label="Ordina"><select name="sort" defaultValue={sort ?? "recent"}><option value="recent">Profili recenti</option><option value="name">Username</option><option value="activity">Ultimo accesso</option></select></Field>
      <button className="btn primary" type="submit">Cerca</button>
      <details className="menu-popover">
        <summary className="btn"><ArrowDownUp size={15} /> Vista</summary>
        <div className="menu-content">
          <Link className="btn ghost" href={href({ density: compact ? "" : "compact", page: String(page) })}>{compact ? "Densità normale" : "Densità compatta"}</Link>
          {Object.entries(optionalColumns).map(([key, label]) => {
            const next = hidden.has(key) ? [...hidden].filter((column) => column !== key) : [...hidden, key];
            return <Link key={key} className="btn ghost" href={href({ columns: next.join(","), page: String(page) })}>{hidden.has(key) ? "Mostra" : "Nascondi"} {label}</Link>;
          })}
        </div>
      </details>
    </form>
    {Object.values(filterLabels).some(Boolean) ? <div className="row active-filters" aria-label="Filtri applicati">
      {Object.entries(filterLabels).filter(([, label]) => Boolean(label)).map(([key, label]) =>
        <Link key={key} className="btn sm" href={href({ [key]: "" })} aria-label={`Rimuovi filtro ${label}`}>{label} ×</Link>
      )}<Link className="btn ghost sm" href={href(reset)}>Azzera</Link>
    </div> : null}
    <Card title="Profili" tight>
      {!members.length ? <Empty>Nessun utente trovato con questi filtri.</Empty> : <div className="table-wrap" role="region" aria-label="Tabella profili" tabIndex={0}>
        <table className={`data user-registry${compact ? " data-compact" : ""}`}>
          <thead><tr>
            <th scope="col">Utente</th>
            {!hidden.has("discord") ? <th scope="col" className="secondary-column">Discord ID</th> : null}
            {!hidden.has("ic") ? <th scope="col">Nome IC</th> : null}
            <th scope="col">Whitelist</th><th scope="col">Verifica</th>
            {!hidden.has("roles") ? <th scope="col" className="secondary-column">Ruoli gestionali</th> : null}
            {!hidden.has("access") ? <th scope="col" className="secondary-column">Ultimo accesso</th> : null}
            <th scope="col">Azioni</th>
          </tr></thead>
          <tbody>{members.map((member) => {
            const name = member.discordUsername ?? member.discordId ?? "Profilo utente";
            const target = `${route}/${member.id}`;
            const avatar = member.discordAvatar && /^https:\/\/cdn\.discordapp\.com\/(?:avatars|embed\/avatars)\//.test(member.discordAvatar) ? member.discordAvatar : null;
            return <tr key={member.id}>
              <td><Link href={target} className="user-cell" prefetch={false}>
                {avatar ? <img className="avatar-initials" src={avatar} alt="" width={28} height={28} loading="lazy" /> : <span className="avatar-initials" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>}
                <span><strong>{name}</strong>{member.panelUserId ? <span className="muted small user-cell-meta">Account pannello</span> : null}</span>
              </Link></td>
              {!hidden.has("discord") ? <td className="secondary-column">{member.discordId ? <CopyableId value={member.discordId} /> : "—"}</td> : null}
              {!hidden.has("ic") ? <td>{[member.icFirstName, member.icLastName].filter(Boolean).join(" ") || "—"}</td> : null}
              <td><Badge tone={member.whitelistStatus === "APPROVED" ? "ok" : member.whitelistStatus === "PENDING" ? "warn" : "neutral"}>{WHITELIST_STATUS_LABELS[member.whitelistStatus] ?? "Nessuna"}</Badge></td>
              <td><Badge tone={member.verificationStatus === "VERIFIED" ? "ok" : "neutral"}>{member.verificationStatus === "VERIFIED" ? "Verificato" : "Non verificato"}</Badge></td>
              {!hidden.has("roles") ? <td className="secondary-column small">{member.assignments.map(({ role }) => role.name).join(", ") || "—"}</td> : null}
              {!hidden.has("access") ? <td className="secondary-column num">{member.lastSeenAt ? formatDateTime(member.lastSeenAt) : "—"}</td> : null}
              <td><Link href={target} className="btn ghost sm" prefetch={false} aria-label={`Apri profilo ${name}`}>Profilo</Link></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      <RegistryPagination page={page} pages={pages} total={results} href={(next) => href({ page: String(next) })} />
    </Card>
  </>;
}
