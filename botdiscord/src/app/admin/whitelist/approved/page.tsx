import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function ApprovedWhitelistsPage() {
  await requireUser("site.whitelist.view");
  const [applications, totalMembers] = await Promise.all([
    db.whitelistApplication.findMany({
      where: { status: "APPROVED" },
      include: { member: true },
      orderBy: { approvedAt: "desc" },
      take: 300,
    }),
    db.member.count({ where: { whitelistStatus: "APPROVED" } }),
  ]);

  return (
    <>
      <PageHeader
        title="WHITELIST APPROVATE #"
        description="Archivio verificabile delle candidature approvate, con dati identificativi, Steam, staff e stato."
        actions={
          <Link href="/admin/whitelist" className="btn sm">
            Dashboard whitelist
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Approvazioni registrate" value={applications.length} />
        <Stat label="Cittadini con whitelist" value={totalMembers} />
        <Stat label="Ultima approvazione" value={formatDateTime(applications[0]?.approvedAt ?? applications[0]?.reviewedAt)} />
        <Stat label="Con voce bianca superata" value={applications.filter((row) => row.voiceStatus === "PASSED").length} />
      </div>

      <Card title="Candidature approvate" tight>
        {applications.length === 0 ? (
          <Empty>Nessuna whitelist approvata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Nome Discord</th>
                  <th>Discord ID</th>
                  <th>Steam</th>
                  <th>Steam Hex</th>
                  <th>Nome e cognome IC</th>
                  <th>Età</th>
                  <th>Candidatura</th>
                  <th>Staff</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => {
                  const steamUrl = application.member.steamId
                    ? `https://steamcommunity.com/profiles/${application.member.steamId}`
                    : null;
                  return (
                    <tr key={application.id}>
                      <td>{application.member.discordUsername ?? "—"}</td>
                      <td className="mono-cell small">{application.member.discordId ?? "—"}</td>
                      <td className="small">
                        {steamUrl ? (
                          <a className="link" href={steamUrl} target="_blank" rel="noreferrer">
                            Profilo Steam
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="mono-cell small">{application.member.steamHex ?? "—"}</td>
                      <td>
                        {[application.member.icFirstName, application.member.icLastName].filter(Boolean).join(" ") || "—"}
                      </td>
                      <td className="num">{application.age ?? application.member.declaredAge ?? "—"}</td>
                      <td className="num">{formatDateTime(application.createdAt)}</td>
                      <td className="small muted">{application.reviewedByTag ?? "—"}</td>
                      <td>
                        <Badge tone="ok">Approvata</Badge>
                      </td>
                      <td>
                        <Link href={`/admin/whitelist/${application.id}`} className="btn sm ghost">
                          Scheda
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
