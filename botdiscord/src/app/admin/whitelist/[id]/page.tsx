import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { steamProfileLink } from "@/lib/whitelist-discord";
import { Badge, Card, Empty, Field, Notice, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import {
  getWhitelistSettings,
  REJECTION_REASONS,
  VOICE_STATUS_LABELS,
  WHITELIST_STATUS_LABELS,
} from "@/server/whitelist";
import { decideWhitelistAction, recordVoiceAction, updateWhitelistDetailsAction } from "../actions";

export const dynamic = "force-dynamic";

function toneFor(status: string): "ok" | "warn" | "danger" | "accent" | "neutral" {
  if (status === "APPROVED") return "ok";
  if (status === "REJECTED") return "danger";
  if (status === "POSTPONED") return "warn";
  if (status === "INTERVIEW" || status === "IN_REVIEW") return "accent";
  return "neutral";
}

export default async function WhitelistDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("site.whitelist.view");
  const { id } = await params;

  const application = await db.whitelistApplication.findUnique({
    where: { id },
    include: { member: true },
  });
  if (!application) notFound();

  const [history, logs, settings, latestAttention] = await Promise.all([
    db.whitelistApplication.findMany({
      where: { memberId: application.memberId },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.logEntry.findMany({
      where: { OR: [{ targetId: application.member.discordId ?? "__none__" }, { meta: { path: ["memberId"], equals: application.memberId } }] },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    getWhitelistSettings(),
    db.citizenAttention.findFirst({
      where: { memberId: application.memberId, resolvedAt: null },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const canApprove = hasPermission(user.permissions, "site.whitelist.approve");
  const canPostpone = hasPermission(user.permissions, "site.whitelist.postpone");
  const canReject = hasPermission(user.permissions, "site.whitelist.reject");
  const canVoice = hasPermission(user.permissions, "site.whitelist.voice");
  const canNotes = hasPermission(user.permissions, "site.citizens.notes");
  const age = application.age ?? application.member.declaredAge ?? null;
  const ageBlocked = age === null || age < settings.minAge;
  const voiceBlocked = settings.voiceRequired && application.voiceStatus !== "PASSED";
  const blocked = ageBlocked || voiceBlocked || application.flaming;
  const answers = application.answers && typeof application.answers === "object" && !Array.isArray(application.answers)
    ? application.answers : {};
  const steamUrl = typeof answers.steam === "string" ? steamProfileLink(answers.steam)
    : application.member.steamId ? steamProfileLink(`https://steamcommunity.com/profiles/${application.member.steamId}`) : null;
  const guildId = process.env.DISCORD_GUILD_ID;
  const threadUrl = guildId && application.discordThreadId ? `https://discord.com/channels/${guildId}/${application.discordThreadId}` : null;

  return (
    <>
      <PageHeader
        title={`Whitelist · ${application.member.discordUsername ?? application.memberId}`}
        description={`Richiesta del ${formatDateTime(application.createdAt)} · stato attuale ${WHITELIST_STATUS_LABELS[application.status] ?? application.status}`}
        actions={
          <div className="row">
            <Link href="/admin/whitelist" className="btn sm">
              Dashboard
            </Link>
            <Link href={`/admin/users/${application.memberId}`} className="btn sm">
              Scheda cittadino
            </Link>
            {threadUrl ? <a href={threadUrl} className="btn sm">Thread Discord</a> : null}
            {threadUrl && application.cmdMessageId ? <a href={`${threadUrl}/${application.cmdMessageId}`} className="btn sm">Screen CMD</a> : null}
          </div>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="Età" value={age ?? "—"} note={`minimo ${settings.minAge}`} />
        <Stat label="Voce bianca" value={VOICE_STATUS_LABELS[application.voiceStatus] ?? application.voiceStatus} />
        <Stat label="Tentativi" value={history.length} />
        <Stat label="Colloquio" value={application.interviewAt ? formatDateTime(application.interviewAt) : "—"} />
        <Stat label="Prossimo tentativo" value={application.retryAt ? formatDateTime(application.retryAt) : "—"} />
      </div>

      {blocked ? (
        <Notice tone="danger">
          {age === null
            ? "Approvazione bloccata: registra l'età del candidato nella scheda."
            : ageBlocked
            ? `Approvazione bloccata: età inferiore a ${settings.minAge} anni.`
            : application.flaming
              ? "Caso di flaming: serve una negazione motivata o una nuova valutazione autorizzata del responsabile."
              : "Approvazione bloccata: la voce bianca obbligatoria non è stata superata."}
        </Notice>
      ) : null}

      <div className="grid cols-2">
        <Card title="Identificazione">
          <div className="kv">
            <div>Nome Discord</div>
            <div>{application.member.discordUsername ?? "—"}</div>
            <div>Discord ID</div>
            <div className="mono-cell">{application.member.discordId ?? "—"}</div>
            <div>Steam</div>
            <div>
              {steamUrl ? (
                <a className="link" href={steamUrl} target="_blank" rel="noreferrer">
                  Apri profilo Steam
                </a>
              ) : (
                "—"
              )}
            </div>
            <div>Steam ID</div>
            <div className="mono-cell">{application.member.steamId ?? "—"}</div>
            <div>Steam Hex</div>
            <div className="mono-cell">{application.member.steamHex ?? "—"}</div>
            <div>Nome e cognome IC</div>
            <div>{[application.member.icFirstName, application.member.icLastName].filter(Boolean).join(" ") || "—"}</div>
            <div>Età</div>
            <div>{age ?? "—"}</div>
            <div>Data candidatura</div>
            <div>{formatDateTime(application.createdAt)}</div>
            <div>Staff responsabile</div>
            <div>{application.reviewedByTag ?? "—"}</div>
            <div>Stato</div>
            <div>
              <Badge tone={toneFor(application.status)}>{WHITELIST_STATUS_LABELS[application.status] ?? application.status}</Badge>
            </div>
            <div>Attenzione cittadino</div>
            <div>{latestAttention ? <Badge tone="warn">{latestAttention.status}</Badge> : "Nessuna"}</div>
          </div>
        </Card>

        <Card title="Background" description="Testo inviato dal candidato.">
          <p className="small" style={{ whiteSpace: "pre-wrap" }}>
            {application.background}
          </p>
          {canApprove ? (
            <form action={updateWhitelistDetailsAction} className="form-grid" style={{ marginTop: 14 }}>
              <input type="hidden" name="applicationId" value={application.id} />
              <Field label="Età verificata">
                <input type="number" name="age" min={0} max={120} defaultValue={age ?? ""} required />
              </Field>
              <Field label="Data e ora colloquio">
                <input
                  type="datetime-local"
                  name="interviewAt"
                  defaultValue={application.interviewAt ? application.interviewAt.toISOString().slice(0, 16) : ""}
                />
              </Field>
              <div className="field" style={{ alignSelf: "end" }}>
                <button type="submit" className="btn sm">
                  Salva dati colloquio
                </button>
              </div>
            </form>
          ) : null}
        </Card>
      </div>

      <Card title="Voce bianca" description="Verifica separata dalle altre valutazioni. Se obbligatoria, l'esito negativo nega la whitelist.">
        <div className="kv" style={{ marginBottom: 12 }}>
          <div>Esito</div>
          <div>
            <Badge tone={application.voiceStatus === "PASSED" ? "ok" : application.voiceStatus === "FAILED" ? "danger" : "warn"}>
              {VOICE_STATUS_LABELS[application.voiceStatus] ?? application.voiceStatus}
            </Badge>
          </div>
          <div>Data verifica</div>
          <div>{formatDateTime(application.voiceVerifiedAt)}</div>
          <div>Staff</div>
          <div>{application.voiceStaffTag ?? "—"}</div>
          {canNotes ? (
            <>
              <div>Note interne</div>
              <div className="small">{application.voiceNotes ?? "—"}</div>
              <div>Motivazione esito negativo</div>
              <div className="small">{application.voiceFailReason ?? "—"}</div>
            </>
          ) : null}
        </div>
        {canVoice ? (
          <form action={recordVoiceAction} className="form-grid">
            <input type="hidden" name="applicationId" value={application.id} />
            <Field label="Esito">
              <select name="voiceStatus" defaultValue={application.voiceStatus}>
                <option value="NOT_VERIFIED">Non verificata</option>
                <option value="PASSED">Superata</option>
                <option value="FAILED">Non superata</option>
              </select>
            </Field>
            <Field label="Note interne">
              <input type="text" name="voiceNotes" defaultValue={application.voiceNotes ?? ""} />
            </Field>
            <Field label="Motivazione esito negativo" span>
              <input type="text" name="voiceFailReason" defaultValue={application.voiceFailReason ?? ""} />
            </Field>
            <div className="field">
              <button type="submit" className="btn primary">
                Registra voce bianca
              </button>
            </div>
          </form>
        ) : null}
      </Card>

      {canApprove && application.status !== "APPROVED" ? (
        <Card title="Workflow" description="Porta la richiesta in valutazione o programma il colloquio senza inviare notifiche automatiche.">
          <div className="row">
            <form action={decideWhitelistAction}>
              <input type="hidden" name="applicationId" value={application.id} />
              <input type="hidden" name="decision" value="IN_REVIEW" />
              <button type="submit" className="btn sm">
                Prendi in valutazione
              </button>
            </form>
            <form action={decideWhitelistAction}>
              <input type="hidden" name="applicationId" value={application.id} />
              <input type="hidden" name="decision" value="INTERVIEW" />
              <button type="submit" className="btn sm">
                Richiedi colloquio
              </button>
            </form>
          </div>
        </Card>
      ) : null}

      <div className="grid cols-2">
        <Card title="Approva whitelist" description="Assegna il ruolo Discord, aggiorna il profilo e notifica il candidato.">
          {application.status === "APPROVED" ? (
            <Notice>Whitelist già approvata il {formatDateTime(application.approvedAt ?? application.reviewedAt)}.</Notice>
          ) : canApprove ? (
            <form action={decideWhitelistAction} className="form-grid">
              <input type="hidden" name="applicationId" value={application.id} />
              <input type="hidden" name="decision" value="APPROVED" />
              {canNotes ? (
                <Field label="Note interne" span>
                  <textarea name="notes" rows={2} />
                </Field>
              ) : null}
              <div className="field">
                <button type="submit" className="btn primary" disabled={blocked}>
                  APPROVA WHITELIST
                </button>
              </div>
            </form>
          ) : (
            <Empty>Non hai il permesso di approvare.</Empty>
          )}
        </Card>

        <Card title="Rimanda whitelist" description="Attesa configurabile e argomenti da ripassare, visibili al candidato.">
          {canPostpone ? (
            <form action={decideWhitelistAction} className="form-grid">
              <input type="hidden" name="applicationId" value={application.id} />
              <input type="hidden" name="decision" value="POSTPONED" />
              <Field label="Motivazione" span>
                <textarea name="postponeReason" rows={2} defaultValue={application.postponeReason ?? ""} required />
              </Field>
              <Field label="Argomenti da ripassare" span>
                <input type="text" name="postponeTopics" defaultValue={application.postponeTopics ?? ""} placeholder="Fear RP, Metagaming, Powergaming" />
              </Field>
              <Field label="Ore di attesa">
                <input type="number" name="postponeHours" min={1} max={720} defaultValue={application.postponeHours ?? settings.defaultPostponeHours} />
              </Field>
              <div className="field" style={{ alignSelf: "end" }}>
                <button type="submit" className="btn">
                  RIMANDA WHITELIST
                </button>
              </div>
            </form>
          ) : (
            <Empty>Non hai il permesso di rimandare.</Empty>
          )}
        </Card>
      </div>

      <Card title="Nega whitelist" description="Motivazione obbligatoria e registrata nell'audit trail.">
        {canReject ? (
          <form action={decideWhitelistAction} className="form-grid">
            <input type="hidden" name="applicationId" value={application.id} />
            <input type="hidden" name="decision" value="REJECTED" />
            <Field label="Motivazione">
              <select name="rejectionReason" defaultValue={application.rejectionReason ?? ""} required>
                <option value="">— seleziona —</option>
                {REJECTION_REASONS.map((reason) => (
                  <option key={reason} value={reason}>
                    {reason}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Flaming">
              <label className="row" style={{ gap: 8 }}>
                <input type="checkbox" name="flaming" defaultChecked={application.flaming} /> Comportamento offensivo durante il colloquio
              </label>
            </Field>
            {canNotes ? (
              <Field label="Note interne" span>
                <textarea name="notes" rows={2} defaultValue={application.reviewNotes ?? ""} />
              </Field>
            ) : null}
            <div className="field">
              <button type="submit" className="btn danger">
                NEGA WHITELIST
              </button>
            </div>
          </form>
        ) : (
          <Empty>Non hai il permesso di negare.</Empty>
        )}
      </Card>

      {application.status === "POSTPONED" ? (
        <Card title="Rimando registrato">
          <div className="kv">
            <div>Motivazione</div>
            <div>{application.postponeReason ?? "—"}</div>
            <div>Argomenti</div>
            <div>{application.postponeTopics ?? "—"}</div>
            <div>Attesa</div>
            <div>{application.postponeHours ?? "—"} ore</div>
            <div>Prossimo tentativo</div>
            <div>{formatDateTime(application.retryAt)}</div>
          </div>
        </Card>
      ) : null}

      <Card title="Storico tentativi" tight>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Data</th>
                <th>Stato</th>
                <th>Età</th>
                <th>Voce bianca</th>
                <th>Staff</th>
                <th>Motivazione</th>
              </tr>
            </thead>
            <tbody>
              {history.map((row) => (
                <tr key={row.id}>
                  <td className="num">{formatDateTime(row.createdAt)}</td>
                  <td>
                    <Badge tone={toneFor(row.status)}>{WHITELIST_STATUS_LABELS[row.status] ?? row.status}</Badge>
                  </td>
                  <td className="num">{row.age ?? "—"}</td>
                  <td className="small">{VOICE_STATUS_LABELS[row.voiceStatus] ?? row.voiceStatus}</td>
                  <td className="small muted">{row.reviewedByTag ?? "—"}</td>
                  <td className="small">{row.rejectionReason ?? row.postponeReason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Timeline e audit" description="Eventi registrati dal pannello e dal bot per questo cittadino." tight>
        {logs.length === 0 ? (
          <Empty>Nessun evento registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Azione</th>
                  <th>Descrizione</th>
                  <th>Eseguito da</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="num">{formatDateTime(log.createdAt)}</td>
                    <td className="small">{log.action}</td>
                    <td className="small">{log.description}</td>
                    <td className="small muted">{log.actorTag ?? "Sistema"}</td>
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
