import type { ApplicationStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { parseBandoQuestions } from "@/lib/bandi";
import { publishBandoPanelAction, reviewBandoApplicationAction, saveBandoAction } from "./actions";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "In attesa",
  APPROVED: "Approvata",
  REJECTED: "Rifiutata",
};

function toneFor(status: string): "warn" | "ok" | "danger" {
  if (status === "APPROVED") return "ok";
  if (status === "REJECTED") return "danger";
  return "warn";
}

function questionsToText(value: unknown): string {
  return parseBandoQuestions(value)
    .map(
      (question) =>
        `${question.section ?? ""} | ${question.key} | ${question.label} | ${question.style} | ${
          question.required ? "si" : "no"
        }`,
    )
    .join("\n");
}

export default async function BandiPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireUser("discord.bandi");
  const params = await searchParams;
  const filter = params.status ?? "PENDING";
  const where: Prisma.ApplicationWhereInput = filter === "all" ? {} : { status: filter as ApplicationStatus };

  const [configs, applications, counts] = await Promise.all([
    db.bandoConfig.findMany({ orderBy: [{ position: "asc" }, { label: "asc" }] }),
    db.application.findMany({ where, orderBy: { createdAt: "desc" }, take: 150 }),
    db.application.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const countOf = (status: string): number => counts.find((row) => row.status === status)?._count._all ?? 0;
  const labelOf = (key: string): string => configs.find((config) => config.key === key)?.label ?? key;

  return (
    <>
      <PageHeader
        title="Bandi e candidature"
        description="Pannello Discord con tutti i bandi, moduli personalizzati, tag dei ruoli dedicati e gestione delle candidature."
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="In attesa" value={countOf("PENDING")} />
        <Stat label="Approvate" value={countOf("APPROVED")} />
        <Stat label="Rifiutate" value={countOf("REJECTED")} />
        <Stat label="Bandi attivi" value={configs.filter((config) => config.enabled).length} note={`su ${configs.length}`} />
      </div>

      <Card title="Pannello Discord" description="Pubblica o aggiorna il messaggio con il menu di tutti i bandi attivi.">
        <form action={publishBandoPanelAction} className="row">
          <div className="field" style={{ maxWidth: 340 }}>
            <label>ID canale bandi</label>
            <input type="text" name="channelId" defaultValue="1579652513471275108" placeholder="1579652513471275108" required />
          </div>
          <button type="submit" className="btn primary" style={{ marginTop: 18 }}>
            Pubblica pannello
          </button>
        </form>
        <p className="muted small" style={{ marginTop: 10 }}>
          Il pannello viene inviato e pinnato dal bot. Le candidature vengono consegnate al canale di destinazione del
          singolo bando con la menzione dei ruoli configurati.
        </p>
      </Card>

      <Card title="Candidature" description="Approva, rifiuta o riapri le candidature ricevute.">
        <div className="row" style={{ marginBottom: 12 }}>
          {[
            ["PENDING", "In attesa"],
            ["APPROVED", "Approvate"],
            ["REJECTED", "Rifiutate"],
            ["all", "Tutte"],
          ].map(([key, label]) => (
            <a key={key} href={`/admin/discord/bandi?status=${key}`} className={`btn sm ${filter === key ? "primary" : "ghost"}`}>
              {label}
            </a>
          ))}
        </div>
        {applications.length === 0 ? (
          <Empty>Nessuna candidatura con questo filtro.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Bando</th>
                  <th>Candidato</th>
                  <th>Canale</th>
                  <th>Stato</th>
                  <th>Inviata</th>
                  <th>Valutata da</th>
                  <th>Note</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {applications.map((application) => (
                  <tr key={application.id}>
                    <td>{labelOf(application.type)}</td>
                    <td className="small">
                      {application.applicantName}
                      {application.discordId ? <span className="muted"> · {application.discordId}</span> : null}
                    </td>
                    <td className="small muted">{application.channelId ?? "—"}</td>
                    <td>
                      <Badge tone={toneFor(application.status)}>{STATUS_LABELS[application.status] ?? application.status}</Badge>
                    </td>
                    <td className="num">{formatDateTime(application.createdAt)}</td>
                    <td className="small muted">{application.reviewedByTag ?? "—"}</td>
                    <td className="small muted">{application.reviewNotes ?? "—"}</td>
                    <td>
                      <div className="row">
                        {application.status !== "APPROVED" ? (
                          <form action={reviewBandoApplicationAction}>
                            <input type="hidden" name="applicationId" value={application.id} />
                            <input type="hidden" name="status" value="APPROVED" />
                            <button type="submit" className="btn sm">
                              Approva
                            </button>
                          </form>
                        ) : null}
                        {application.status !== "REJECTED" ? (
                          <form action={reviewBandoApplicationAction}>
                            <input type="hidden" name="applicationId" value={application.id} />
                            <input type="hidden" name="status" value="REJECTED" />
                            <button type="submit" className="btn sm ghost">
                              Rifiuta
                            </button>
                          </form>
                        ) : null}
                        {application.status !== "PENDING" ? (
                          <form action={reviewBandoApplicationAction}>
                            <input type="hidden" name="applicationId" value={application.id} />
                            <input type="hidden" name="status" value="PENDING" />
                            <button type="submit" className="btn sm ghost">
                              Riapri
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Configurazione bandi"
        description="Apri/chiudi un bando, cambia testi, domande, canale di destinazione e ruoli da taggare."
      >
        <div style={{ display: "grid", gap: 10 }}>
          {configs.map((config) => (
            <details key={config.id} className="card" style={{ padding: 0 }}>
              <summary style={{ cursor: "pointer", padding: "12px 14px" }}>
                <strong>
                  {config.emoji ? `${config.emoji} ` : ""}
                  {config.label}
                </strong>{" "}
                <Badge tone={config.enabled ? "ok" : "neutral"}>{config.enabled ? "Aperto" : "Chiuso"}</Badge>{" "}
                <span className="muted small">
                  · {parseBandoQuestions(config.questions).length} domande · destinazione {config.destinationChannelId ?? "—"} ·{" "}
                  {config.roleIds.length} ruoli · {config.grantRoleIds.length} da assegnare
                </span>
              </summary>
              <form action={saveBandoAction} className="form-grid" style={{ padding: 14 }}>
                <input type="hidden" name="id" value={config.id} />
                <Field label="Nome bando">
                  <input type="text" name="label" defaultValue={config.label} required />
                </Field>
                <Field label="Emoji">
                  <input type="text" name="emoji" defaultValue={config.emoji ?? ""} placeholder="🚗" />
                </Field>
                <Field label="Titolo">
                  <input type="text" name="title" defaultValue={config.title} />
                </Field>
                <Field label="Posizione">
                  <input type="number" name="position" defaultValue={config.position} min={0} />
                </Field>
                <Field
                  label="Categoria canali candidature"
                  hint="ID della categoria Discord in cui il bot crea un canale privato per ogni candidatura, visibile solo al candidato e al ruolo del bando."
                >
                  <input type="text" name="destinationChannelId" defaultValue={config.destinationChannelId ?? ""} />
                </Field>
                <Field label="Ruoli da menzionare" hint="ID ruolo separati da virgola o spazio.">
                  <input type="text" name="roleIds" defaultValue={config.roleIds.join(", ")} />
                </Field>
                <Field
                  label="Ruoli da assegnare all'approvazione"
                  hint="Assegnati solo quando il ruolo dedicato approva da Discord o dal pannello. Non vengono dati alla candidatura."
                >
                  <input type="text" name="grantRoleIds" defaultValue={config.grantRoleIds.join(", ")} />
                </Field>
                <Field label="Descrizione" span>
                  <textarea name="description" rows={2} defaultValue={config.description} />
                </Field>
                <Field
                  label="Domande"
                  span
                  hint="Una per riga: Sezione | chiave | Etichetta | short/long | si/no. Massimo 5 domande per passaggio."
                >
                  <textarea name="questions" rows={Math.min(Math.max(parseBandoQuestions(config.questions).length, 4), 16)} defaultValue={questionsToText(config.questions)} />
                </Field>
                <Field label="Stato">
                  <label className="row" style={{ gap: 8 }}>
                    <input type="checkbox" name="enabled" defaultChecked={config.enabled} /> Bando aperto
                  </label>
                </Field>
                <div className="row" style={{ alignItems: "end" }}>
                  <button type="submit" className="btn primary">
                    Salva bando
                  </button>
                </div>
              </form>
            </details>
          ))}
        </div>
      </Card>
    </>
  );
}
