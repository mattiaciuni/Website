import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { createAttentionAction, resolveAttentionAction } from "../actions";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  ATTENTION: "Attenzione",
  WATCH: "Da monitorare",
  VERIFYING: "In verifica",
  REPORTED: "Segnalato",
  SUSPENDED: "Sospeso",
  NONE: "Nessuna anomalia",
};

const CATEGORY_LABELS: Record<string, string> = {
  NOTE: "Annotazione interna",
  CONDUCT: "Comportamento",
  WHITELIST: "Whitelist",
  RP: "Qualità RP",
  REPORT: "Segnalazione",
  PROVISION: "Provvedimento",
};

export default async function AttentionPage() {
  const user = await requireUser("site.citizens.notes");
  const canManage = hasPermission(user.permissions, "site.citizens.attention");

  const [records, members, counts] = await Promise.all([
    db.citizenAttention.findMany({
      include: { member: true },
      orderBy: [{ resolvedAt: "asc" }, { createdAt: "desc" }],
      take: 300,
    }),
    db.member.findMany({ orderBy: { discordUsername: "asc" }, take: 500 }),
    db.citizenAttention.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const countOf = (status: string): number => counts.find((row) => row.status === status)?._count._all ?? 0;

  return (
    <>
      <PageHeader
        title="Cittadini attenzionati"
        description="Annotazioni e provvedimenti distinti: una segnalazione non modifica automaticamente whitelist o sanzioni."
        actions={
          <Link href="/admin/citizens" className="btn sm">
            Database cittadini
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Attenzione" value={countOf("ATTENTION")} />
        <Stat label="Da monitorare" value={countOf("WATCH")} />
        <Stat label="Segnalati" value={countOf("REPORTED")} />
        <Stat label="Sospesi" value={countOf("SUSPENDED")} />
      </div>

      <Card title="Nuova segnalazione" description="Distingui una semplice annotazione da un provvedimento effettivo.">
        {canManage ? (
          <form action={createAttentionAction} className="form-grid">
            <Field label="Cittadino">
              <select name="memberId" defaultValue="" required>
                <option value="">— seleziona —</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.discordUsername ?? member.discordId ?? member.id}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Categoria">
              <select name="category" defaultValue="NOTE">
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Stato">
              <select name="status" defaultValue="ATTENTION">
                {Object.entries(STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Motivazione" span>
              <input type="text" name="reason" required placeholder="Motivo della segnalazione" />
            </Field>
            <Field label="Note riservate" span>
              <textarea name="notes" rows={2} />
            </Field>
            <Field label="Prove o allegati" span hint="Link a prove, ticket o documenti autorizzati.">
              <input type="text" name="evidence" placeholder="https://..." />
            </Field>
            <div className="field">
              <button type="submit" className="btn primary">
                Registra segnalazione
              </button>
            </div>
          </form>
        ) : (
          <Empty>Non hai il permesso di gestire le segnalazioni.</Empty>
        )}
      </Card>

      <Card title="Segnalazioni" tight>
        {records.length === 0 ? (
          <Empty>Nessuna segnalazione registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Cittadino</th>
                  <th>Stato</th>
                  <th>Categoria</th>
                  <th>Motivazione</th>
                  <th>Prove</th>
                  <th>Staff</th>
                  <th>Data</th>
                  <th>Chiusa</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <Link href={`/admin/users/${record.memberId}`} className="link">
                        {record.member.discordUsername ?? record.memberId}
                      </Link>
                    </td>
                    <td>
                      <Badge tone={record.status === "SUSPENDED" || record.status === "REPORTED" ? "danger" : "warn"}>
                        {STATUS_LABELS[record.status] ?? record.status}
                      </Badge>
                    </td>
                    <td className="small">{CATEGORY_LABELS[record.category] ?? record.category}</td>
                    <td className="small">{record.reason}</td>
                    <td className="small">
                      {record.evidence ? (
                        <a className="link" href={record.evidence} target="_blank" rel="noreferrer">
                          Apri
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="small muted">{record.createdByTag}</td>
                    <td className="num">{formatDateTime(record.createdAt)}</td>
                    <td className="small">{record.resolvedAt ? formatDateTime(record.resolvedAt) : "—"}</td>
                    <td>
                      {canManage && !record.resolvedAt ? (
                        <form action={resolveAttentionAction}>
                          <input type="hidden" name="id" value={record.id} />
                          <button type="submit" className="btn sm ghost">
                            Chiudi
                          </button>
                        </form>
                      ) : null}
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
