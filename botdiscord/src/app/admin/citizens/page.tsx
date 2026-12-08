import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { WHITELIST_STATUS_LABELS } from "@/server/whitelist";

export const dynamic = "force-dynamic";

export default async function CitizensPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; whitelist?: string; attention?: string }>;
}) {
  await requireUser("site.citizens.view");
  const params = await searchParams;
  const where: Prisma.MemberWhereInput = {};
  if (params.q) {
    where.OR = [
      { discordUsername: { contains: params.q, mode: "insensitive" } },
      { discordId: { contains: params.q } },
      { icFirstName: { contains: params.q, mode: "insensitive" } },
      { icLastName: { contains: params.q, mode: "insensitive" } },
      { steamHex: { contains: params.q, mode: "insensitive" } },
      { steamId: { contains: params.q } },
    ];
  }
  if (params.whitelist) where.whitelistStatus = params.whitelist as Prisma.MemberWhereInput["whitelistStatus"];
  if (params.attention) {
    where.attentionRecords = { some: { status: params.attention, resolvedAt: null } };
  }

  const [members, counts, attentionCount] = await Promise.all([
    db.member.findMany({
      where,
      include: {
        attentionRecords: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 1 },
        whitelists: { orderBy: { createdAt: "desc" }, take: 1 },
        _count: { select: { applications: true, whitelists: true, appointments: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 300,
    }),
    db.member.groupBy({ by: ["whitelistStatus"], _count: { _all: true } }),
    db.citizenAttention.count({ where: { resolvedAt: null, status: { not: "NONE" } } }),
  ]);
  const countOf = (key: string): number => counts.find((row) => row.whitelistStatus === key)?._count._all ?? 0;

  return (
    <>
      <PageHeader
        title="Cittadini"
        description="Database centrale: identificazione, whitelist, attività e gestione interna in un'unica scheda."
        actions={
          <Link href="/admin/citizens/attention" className="btn sm">
            Cittadini attenzionati
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Cittadini" value={counts.reduce((sum, row) => sum + row._count._all, 0)} />
        <Stat label="Con whitelist" value={countOf("APPROVED")} />
        <Stat label="In attesa" value={countOf("PENDING") + countOf("IN_REVIEW") + countOf("INTERVIEW")} />
        <Stat label="Attenzionati" value={attentionCount} />
      </div>

      <Card title="Ricerca rapida" tight>
        <form method="get" className="form-grid" style={{ padding: 14 }}>
          <Field label="Cerca">
            <input type="text" name="q" defaultValue={params.q ?? ""} placeholder="Discord, nome IC, Steam ID o Hex" />
          </Field>
          <Field label="Whitelist">
            <select name="whitelist" defaultValue={params.whitelist ?? ""}>
              <option value="">Tutte</option>
              {Object.entries(WHITELIST_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Attenzione">
            <select name="attention" defaultValue={params.attention ?? ""}>
              <option value="">Tutte</option>
              <option value="ATTENTION">Attenzione</option>
              <option value="WATCH">Da monitorare</option>
              <option value="VERIFYING">In verifica</option>
              <option value="REPORTED">Segnalato</option>
              <option value="SUSPENDED">Sospeso</option>
            </select>
          </Field>
          <div className="field" style={{ alignSelf: "end" }}>
            <button type="submit" className="btn primary">
              Cerca
            </button>
          </div>
        </form>
      </Card>

      <Card title="Database cittadini" tight>
        {members.length === 0 ? (
          <Empty>Nessun cittadino trovato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Cittadino</th>
                  <th>Discord ID</th>
                  <th>Nome IC</th>
                  <th>Steam Hex</th>
                  <th>Whitelist</th>
                  <th>Attenzione</th>
                  <th>Candidature</th>
                  <th>Appuntamenti</th>
                  <th>Registrato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id}>
                    <td>
                      <Link href={`/admin/users/${member.id}`} className="link">
                        {member.discordUsername ?? member.discordId ?? member.id}
                      </Link>
                    </td>
                    <td className="mono-cell small">{member.discordId ?? "—"}</td>
                    <td className="small">{[member.icFirstName, member.icLastName].filter(Boolean).join(" ") || "—"}</td>
                    <td className="mono-cell small">{member.steamHex ?? "—"}</td>
                    <td>
                      <Badge tone={member.whitelistStatus === "APPROVED" ? "ok" : member.whitelistStatus === "REJECTED" ? "danger" : "warn"}>
                        {WHITELIST_STATUS_LABELS[member.whitelistStatus] ?? member.whitelistStatus}
                      </Badge>
                    </td>
                    <td>
                      {member.attentionRecords[0] ? (
                        <Badge tone="warn">{member.attentionRecords[0].status}</Badge>
                      ) : (
                        <span className="muted small">Nessuna</span>
                      )}
                    </td>
                    <td className="num">{member._count.applications}</td>
                    <td className="num">{member._count.appointments}</td>
                    <td className="num">{formatDateTime(member.createdAt)}</td>
                    <td>
                      <Link href={`/admin/users/${member.id}`} className="btn sm ghost">
                        Scheda
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
