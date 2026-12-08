import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { VOICE_STATUS_LABELS, WHITELIST_STATUS_LABELS } from "@/server/whitelist";

export const dynamic = "force-dynamic";

function remainingLabel(date: Date | null | undefined): string {
  if (!date) return "—";
  const diff = date.getTime() - Date.now();
  if (diff <= 0) return "Scaduto: puoi ripresentare la richiesta";
  const hours = Math.floor(diff / 3_600_000);
  const minutes = Math.ceil((diff % 3_600_000) / 60_000);
  if (hours >= 24) return `${Math.floor(hours / 24)} giorni e ${hours % 24} ore`;
  return `${hours} ore e ${minutes} minuti`;
}

export default async function MyWhitelistPage() {
  const user = await requireUser();
  const member = user.memberId
    ? await db.member.findUnique({
        where: { id: user.memberId },
        include: { whitelists: { orderBy: { createdAt: "desc" }, take: 20 } },
      })
    : null;

  if (!member) {
    return (
      <>
        <PageHeader title="La mia whitelist" description="Profilo cittadino Riverside RP." />
        <Card>
          <Empty>Il tuo account pannello non è ancora collegato a un profilo cittadino. Contatta lo staff.</Empty>
        </Card>
      </>
    );
  }

  const latest = member.whitelists[0] ?? null;
  const status = member.whitelistStatus;
  const remaining = latest?.retryAt ? remainingLabel(latest.retryAt) : "—";

  return (
    <>
      <PageHeader
        title="La mia whitelist"
        description="Stato della candidatura, voce bianca e indicazioni comunicabili. Le note interne dello staff non sono visibili."
        actions={
          <Link href="/admin" className="btn sm">
            Torna al pannello
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Stato" value={WHITELIST_STATUS_LABELS[status] ?? status} />
        <Stat label="Richiesta" value={latest ? formatDateTime(latest.createdAt) : "—"} />
        <Stat label="Colloquio" value={latest?.interviewAt || latest?.reviewedAt ? formatDateTime(latest.interviewAt ?? latest.reviewedAt) : "—"} />
        <Stat label="Voce bianca" value={latest ? (VOICE_STATUS_LABELS[latest.voiceStatus] ?? latest.voiceStatus) : "—"} />
      </div>

      <Card title="Candidatura attuale">
        {!latest ? (
          <Empty>Non hai ancora inviato una richiesta whitelist.</Empty>
        ) : (
          <div className="kv">
            <div>Stato</div>
            <div>
              <Badge tone={latest.status === "APPROVED" ? "ok" : latest.status === "REJECTED" ? "danger" : "warn"}>
                {WHITELIST_STATUS_LABELS[latest.status] ?? latest.status}
              </Badge>
            </div>
            <div>Data richiesta</div>
            <div>{formatDateTime(latest.createdAt)}</div>
            <div>Data colloquio</div>
            <div>{formatDateTime(latest.interviewAt ?? latest.reviewedAt)}</div>
            <div>Voce bianca</div>
            <div>{VOICE_STATUS_LABELS[latest.voiceStatus] ?? latest.voiceStatus}</div>
            <div>Argomenti da ripassare</div>
            <div>{latest.postponeTopics ?? "—"}</div>
            <div>Motivazione del rimando</div>
            <div>{latest.postponeReason ?? "—"}</div>
            <div>Tempo di attesa residuo</div>
            <div>{remaining}</div>
            <div>Prossimo tentativo</div>
            <div>{formatDateTime(latest.retryAt)}</div>
            <div>Esito finale</div>
            <div>
              {latest.status === "APPROVED"
                ? "Whitelist approvata"
                : latest.status === "REJECTED"
                  ? latest.rejectionReason ?? "Whitelist negata"
                  : "In corso"}
            </div>
          </div>
        )}
      </Card>

      <Card title="Storico tentativi" tight>
        {member.whitelists.length === 0 ? (
          <Empty>Nessun tentativo registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Stato</th>
                  <th>Voce bianca</th>
                  <th>Argomenti</th>
                  <th>Prossimo tentativo</th>
                </tr>
              </thead>
              <tbody>
                {member.whitelists.map((row) => (
                  <tr key={row.id}>
                    <td className="num">{formatDateTime(row.createdAt)}</td>
                    <td>{WHITELIST_STATUS_LABELS[row.status] ?? row.status}</td>
                    <td className="small">{VOICE_STATUS_LABELS[row.voiceStatus] ?? row.voiceStatus}</td>
                    <td className="small">{row.postponeTopics ?? "—"}</td>
                    <td className="num">{formatDateTime(row.retryAt)}</td>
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
