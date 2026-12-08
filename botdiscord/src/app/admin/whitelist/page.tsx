import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, PageTabs, RegistryPagination, Stat } from "@/components/ui";
import { DialogTrigger, SubmitButton } from "@/components/registry-controls";
import { formatDateTime } from "@/lib/format";
import { getWhitelistSettings, WHITELIST_STATUS_LABELS } from "@/server/whitelist";
import { createWhitelistAction, publishWhitelistPanelsAction, saveWhitelistSettingsAction } from "./actions";

export const dynamic = "force-dynamic";

type Search = {
  status?: string;
  staff?: string;
  from?: string;
  to?: string;
  ageMin?: string;
  ageMax?: string;
  discordId?: string;
  steamHex?: string;
  tab?: string;
  page?: string;
};

function toneFor(status: string): "ok" | "warn" | "danger" | "accent" | "neutral" {
  if (status === "APPROVED") return "ok";
  if (status === "REJECTED") return "danger";
  if (status === "POSTPONED") return "warn";
  if (status === "INTERVIEW" || status === "IN_REVIEW") return "accent";
  return "neutral";
}

export default async function WhitelistPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser("site.whitelist.view");
  const params = await searchParams;
  const requestedStatus = params.status ?? (params.tab === "all" ? "" : "PENDING");
  const status = requestedStatus && Object.hasOwn(WHITELIST_STATUS_LABELS, requestedStatus) ? requestedStatus : requestedStatus ? "PENDING" : "";

  const where: Prisma.WhitelistApplicationWhereInput = {};
  if (status) where.status = status as Prisma.WhitelistApplicationWhereInput["status"];
  if (params.staff) where.reviewedByTag = { contains: params.staff, mode: "insensitive" };
  if (params.from || params.to) {
    where.createdAt = {};
    if (params.from) where.createdAt.gte = new Date(params.from);
    if (params.to) where.createdAt.lte = new Date(`${params.to}T23:59:59`);
  }
  const ageFilter: Prisma.IntNullableFilter = {};
  if (params.ageMin) ageFilter.gte = Number(params.ageMin);
  if (params.ageMax) ageFilter.lte = Number(params.ageMax);
  if (Object.keys(ageFilter).length > 0) where.age = ageFilter;
  if (params.discordId || params.steamHex) {
    where.member = {
      ...(params.discordId ? { discordId: { contains: params.discordId } } : {}),
      ...(params.steamHex ? { steamHex: { contains: params.steamHex, mode: "insensitive" } } : {}),
    };
  }

  const [filtered, counts, voiceQueue, settings, members] = await Promise.all([
    db.whitelistApplication.count({ where }),
    db.whitelistApplication.groupBy({ by: ["status"], _count: { _all: true } }),
    db.whitelistApplication.count({
      where: { status: { in: ["PENDING", "IN_REVIEW", "INTERVIEW"] }, voiceStatus: "NOT_VERIFIED" },
    }),
    getWhitelistSettings(),
    db.member.findMany({
      where: { whitelistStatus: { in: ["NONE", "REJECTED"] } },
      orderBy: { discordUsername: "asc" },
      take: 300,
    }),
  ]);

  const pageSize = 40;
  const pages = Math.max(1, Math.ceil(filtered / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const rows = await db.whitelistApplication.findMany({ where, include: { member: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize });
  const base = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string" && Boolean(entry[1])));
  base.delete("page");
  function withStatus(next: string) {
    const query = new URLSearchParams(base);
    query.delete("status");
    query.delete("tab");
    if (next) query.set("status", next); else query.set("tab", "all");
    return `/admin/whitelist?${query}`;
  }
  const countOf = (key: string): number => counts.find((row) => row.status === key)?._count._all ?? 0;
  const canSettings = hasPermission(user.permissions, "site.whitelist.settings");

  return (
    <>
      <PageHeader
        title="Whitelist"
        description="Valuta candidature, colloqui e verifica vocale."
        actions={
          <div className="row">
            <Link href="/admin/whitelist/approved" className="btn sm">Whitelist approvate</Link>
            {canSettings ? <form action={publishWhitelistPanelsAction}>
              <button type="submit" className="btn sm">Sincronizza pannelli Discord</button>
            </form> : null}
          </div>
        }
      />

      <div className="stats-strip">
        <Stat label="Colloqui" value={countOf("INTERVIEW")} />
        <Stat label="Voce bianca da verificare" value={voiceQueue} />
        <Stat label="Età minima" value={`${settings.minAge} anni`} note={`attesa ${settings.defaultPostponeHours} h`} />
      </div>

      <PageTabs label="Stati candidatura" items={[
        { href: withStatus(""), label: `Tutte · ${counts.reduce((sum, row) => sum + row._count._all, 0)}`, active: !status },
        ...["PENDING", "IN_REVIEW", "INTERVIEW", "APPROVED", "POSTPONED", "REJECTED"].map((key) => ({
          href: withStatus(key), label: `${WHITELIST_STATUS_LABELS[key]} · ${countOf(key)}`, active: status === key,
        })),
        ...(hasPermission(user.permissions, "site.citizens.notes") ? [{ href: "/admin/citizens/attention", label: "Attenzionati" }] : []),
      ]} />
      <form method="get" className="registry-toolbar">
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="tab" value={params.tab ?? ""} />
        <Field label="Discord ID"><input type="text" name="discordId" defaultValue={params.discordId ?? ""} /></Field>
        <Field label="Staff responsabile"><input type="text" name="staff" defaultValue={params.staff ?? ""} /></Field>
        <details className="menu-popover filter-menu">
          <summary className="btn">Filtri avanzati</summary>
          <div className="menu-content filter-content form-grid">
          <Field label="Dal">
            <input type="date" name="from" defaultValue={params.from ?? ""} />
          </Field>
          <Field label="Al">
            <input type="date" name="to" defaultValue={params.to ?? ""} />
          </Field>
          <Field label="Età minima">
            <input type="number" name="ageMin" defaultValue={params.ageMin ?? ""} min={0} />
          </Field>
          <Field label="Età massima">
            <input type="number" name="ageMax" defaultValue={params.ageMax ?? ""} min={0} />
          </Field>
          <Field label="Steam Hex" span>
            <input type="text" name="steamHex" defaultValue={params.steamHex ?? ""} />
          </Field>
          <button type="submit" className="btn primary span-2">Applica filtri</button>
          </div>
        </details>
        <button type="submit" className="btn primary">Cerca</button>
      </form>

      <Card title="Richieste" description="Apri la scheda per consultare background, controlli e decisioni." tight>
        {rows.length === 0 ? (
          <Empty>Nessuna richiesta con questi filtri.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Candidato</th>
                  <th>Discord ID</th>
                  <th>Età</th>
                  <th>Voce bianca</th>
                  <th>Stato</th>
                  <th>Richiesta</th>
                  <th>Staff</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((application) => (
                  <tr key={application.id}>
                    <td>
                      <Link href={`/admin/whitelist/${application.id}`} className="link">
                        {[application.member.icFirstName, application.member.icLastName].filter(Boolean).join(" ") ||
                          application.member.discordUsername ||
                          application.memberId}
                      </Link>
                    </td>
                    <td className="mono-cell small">{application.member.discordId ?? "—"}</td>
                    <td className="num">{application.age ?? application.member.declaredAge ?? "—"}</td>
                    <td className="small">
                      {application.voiceStatus === "PASSED" ? "Superata" : application.voiceStatus === "FAILED" ? "Non superata" : "Non verificata"}
                    </td>
                    <td>
                      <Badge tone={toneFor(application.status)}>{WHITELIST_STATUS_LABELS[application.status] ?? application.status}</Badge>
                    </td>
                    <td className="num">{formatDateTime(application.createdAt)}</td>
                    <td className="small muted">{application.reviewedByTag ?? "—"}</td>
                    <td>
                      <Link href={`/admin/whitelist/${application.id}`} className="btn sm ghost">
                        Scheda
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <RegistryPagination page={page} pages={pages} total={filtered} href={(next) => {
          const query = new URLSearchParams(base); query.set("page", String(next)); return `/admin/whitelist?${query}`;
        }} />
      </Card>

      {canSettings ? (
        <Card title="Requisiti whitelist" description="Le regole vengono applicate dal backend a ogni decisione.">
          <form action={saveWhitelistSettingsAction} className="form-grid">
            <Field label="Età minima">
              <input type="number" name="minAge" defaultValue={settings.minAge} min={13} max={30} />
            </Field>
            <Field label="Attesa predefinita (ore)">
              <input type="number" name="defaultPostponeHours" defaultValue={settings.defaultPostponeHours} min={1} max={720} />
            </Field>
            <Field label="Voce bianca">
              <label className="row" style={{ gap: 8 }}>
                <input type="checkbox" name="voiceRequired" defaultChecked={settings.voiceRequired} /> Obbligatoria per approvare
              </label>
            </Field>
            <div className="field" style={{ alignSelf: "end" }}>
              <button type="submit" className="btn primary">
                Salva requisiti
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <DialogTrigger label="Registra richiesta" title="Registra richiesta">
        <form action={createWhitelistAction} className="form-grid">
          <Field label="Cittadino">
            <select name="memberId" defaultValue="">
              <option value="">— seleziona —</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.discordUsername ?? member.discordId ?? member.id}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Età dichiarata">
            <input type="number" name="age" min={0} max={99} />
          </Field>
          <Field label="Background" span>
            <textarea name="background" rows={5} placeholder="Storia del personaggio, esperienza RP, motivazione" required />
          </Field>
          <div className="field">
            <SubmitButton>Registra richiesta</SubmitButton>
          </div>
        </form>
      </DialogTrigger>
    </>
  );
}
