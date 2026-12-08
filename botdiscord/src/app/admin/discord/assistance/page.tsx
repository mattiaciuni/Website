import Link from "next/link";
import type { AssistanceStatus, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import {
  ASSISTANCE_CALL_REASONS,
  DEFAULT_ASSISTANCE_QUESTIONS,
  parseAssistanceQuestions,
} from "@/lib/assistance";
import {
  callUserAction,
  claimAssistanceAction,
  closeAssistanceAction,
  publishAssistancePanelAction,
  retryAssistanceDeliveryAction,
  revokeCalledAccessAction,
  saveAssistanceConfigAction,
  syncAssistanceChannelsAction,
} from "./actions";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  PENDING: "In attesa",
  IN_PROGRESS: "In lavorazione",
  WAITING_INFO: "In attesa informazioni",
  CLOSED: "Chiusa",
};

function statusTone(status: string): "ok" | "warn" | "danger" | "accent" | "neutral" {
  if (status === "PENDING") return "accent";
  if (status === "IN_PROGRESS" || status === "WAITING_INFO") return "warn";
  return "neutral";
}

function questionsToText(config: { questions: unknown } | null): string {
  const questions = config ? parseAssistanceQuestions(config.questions) : DEFAULT_ASSISTANCE_QUESTIONS;
  return questions
    .map(
      (question) =>
        `${question.key} | ${question.label} | ${question.style} | ${question.required ? "si" : "no"} | ${question.maxLength}`,
    )
    .join("\n");
}

function requestNumber(number: number): string {
  return `#${String(number).padStart(4, "0")}`;
}

export default async function AssistancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requireUser("discord.assistance");
  const params = await searchParams;
  const view = params.status ?? "active";
  const search = (params.q ?? "").trim();

  const statusFilter: AssistanceStatus[] | undefined =
    view === "active"
      ? ["PENDING", "IN_PROGRESS", "WAITING_INFO"]
      : view === "closed"
        ? ["CLOSED"]
        : view === "all"
          ? undefined
          : [view as AssistanceStatus];

  const where: Prisma.AssistanceRequestWhereInput = {
    ...(statusFilter ? { status: { in: statusFilter } } : {}),
    ...(search
      ? {
          OR: [
            { discordTag: { contains: search, mode: "insensitive" as const } },
            { icName: { contains: search, mode: "insensitive" as const } },
            { steamName: { contains: search, mode: "insensitive" as const } },
            ...(/^\d+$/.test(search) ? [{ number: Number(search) }] : []),
          ],
        }
      : {}),
  };

  const [config, roles, requests, counts, events, called] = await Promise.all([
    db.assistanceConfig.findUnique({ where: { id: "main" } }),
    db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
    db.assistanceRequest.findMany({ where, orderBy: { createdAt: "desc" }, take: 100 }),
    db.assistanceRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    db.assistanceEvent.findMany({ orderBy: { createdAt: "desc" }, take: 25 }),
    db.assistanceAccess.findMany({ where: { active: true }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);

  const countOf = (status: string): number => counts.find((row) => row.status === status)?._count._all ?? 0;
  const roleName = (roleId: string | null | undefined): string => {
    if (!roleId) return "non configurato";
    const role = roles.find((entry) => entry.roleId === roleId);
    return role ? `${role.name} · ${roleId}` : `${roleId} (non trovato)`;
  };

  return (
    <>
      <PageHeader
        title="Modulo assistenza"
        description="Modulo Discord con modal, richieste staff, presa in carico, richieste informazioni e chiusura sincronizzata con i ticket."
        actions={
          <Link href="/admin/tickets?category=supporto" className="btn sm">
            Ticket SUPPORTO
          </Link>
        }
      />

      <div className="grid cols-4" style={{ marginBottom: 16 }}>
        <Stat label="In attesa" value={countOf("PENDING")} />
        <Stat label="In lavorazione" value={countOf("IN_PROGRESS")} />
        <Stat label="In attesa informazioni" value={countOf("WAITING_INFO")} />
        <Stat label="Chiuse" value={countOf("CLOSED")} />
      </div>

      <Card title="Pannello di apertura" description="Messaggio permanente con il pulsante RICHIEDI ASSISTENZA.">
        <form action={publishAssistancePanelAction} className="row">
          <div className="field" style={{ maxWidth: 320 }}>
            <label>ID canale Discord</label>
            <input
              type="text"
              name="channelId"
              defaultValue={config?.channelId ?? "1579487315074748448"}
              placeholder="123456789012345678"
              required
            />
          </div>
          <button type="submit" className="btn primary" style={{ marginTop: 18 }}>
            Pubblica modulo
          </button>
        </form>
        <p className="muted small" style={{ marginTop: 10 }}>
          Il bot esegue il comando entro pochi secondi. Canale attuale: {config?.channelId ?? "non configurato"} ·
          Destinazione: {config?.destinationChannelId ?? "non configurata"}.
        </p>
      </Card>

      <Card title="Configurazione" description="Canali, ruolo staff, testi e domande del modal (massimo 5).">
        <form action={saveAssistanceConfigAction} className="form-grid">
          <Field label="Canale di apertura">
            <input type="text" name="channelId" defaultValue={config?.channelId ?? ""} placeholder="1579487315074748448" />
          </Field>
          <Field label="Canale di destinazione">
            <input
              type="text"
              name="destinationChannelId"
              defaultValue={config?.destinationChannelId ?? ""}
              placeholder="1579599492477354006"
            />
          </Field>
          <Field label="Ruolo staff da menzionare">
            <select name="staffRoleId" defaultValue={config?.staffRoleId ?? ""}>
              <option value="">— non configurato —</option>
              {roles.map((role) => (
                <option key={role.roleId} value={role.roleId}>
                  {role.name} · {role.roleId}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ruoli operatore aggiuntivi (ID separati da virgola)" hint="Possono gestire le richieste oltre al ruolo staff.">
            <input type="text" name="staffRoleIds" defaultValue={(config?.staffRoleIds ?? []).join(", ")} />
          </Field>
          <Field
            label="Canali sbloccati dal modulo (ID separati da virgola)"
            hint="Accesso personale concesso al completamento del modulo."
          >
            <input
              type="text"
              name="assistanceChannelIds"
              defaultValue={(config?.assistanceChannelIds ?? []).join(", ")}
              placeholder="1579487315074748451, 1579487315074748452"
            />
          </Field>
          <Field label="Canale CHIAMATI dallo staff">
            <input type="text" name="calledChannelId" defaultValue={config?.calledChannelId ?? ""} placeholder="1579487315074748450" />
          </Field>
          <Field label="Canale assistenza Admin">
            <input type="text" name="adminChannelId" defaultValue={config?.adminChannelId ?? ""} placeholder="1579487315322081458" />
          </Field>
          <Field label="Canale assistenza Owner">
            <input type="text" name="ownerChannelId" defaultValue={config?.ownerChannelId ?? ""} placeholder="1579487315322081459" />
          </Field>
          <Field label="Ruoli con accesso assistenza Admin (ID separati da virgola)">
            <input type="text" name="adminRoleIds" defaultValue={(config?.adminRoleIds ?? []).join(", ")} />
          </Field>
          <Field label="Ruoli con accesso assistenza Owner (ID separati da virgola)">
            <input type="text" name="ownerRoleIds" defaultValue={(config?.ownerRoleIds ?? []).join(", ")} />
          </Field>
          <Field
            label="Ruoli base da escludere dal canale CHIAMATI (ID separati da virgola)"
            hint="Solo gli utenti chiamati dallo staff devono vedere il canale."
          >
            <input type="text" name="baseRoleIds" defaultValue={(config?.baseRoleIds ?? []).join(", ")} />
          </Field>
          <Field label="Titolo del modulo">
            <input type="text" name="title" defaultValue={config?.title ?? "MODULO ASSISTENZA"} />
          </Field>
          <Field label="Etichetta pulsante">
            <input type="text" name="buttonLabel" defaultValue={config?.buttonLabel ?? "RICHIEDI ASSISTENZA"} />
          </Field>
          <Field label="Descrizione nel canale di apertura" span>
            <textarea name="description" defaultValue={config?.description ?? ""} rows={3} />
          </Field>
          <Field label="Messaggio di conferma nei DM" span>
            <textarea name="confirmationMessage" defaultValue={config?.confirmationMessage ?? ""} rows={2} />
          </Field>
          <Field
            label="Domande del modulo"
            span
            hint="Una per riga: chiave | Etichetta | short/long | obbligatoria si/no | lunghezza massima. Aggiungi o rimuovi righe per gestire le domande."
          >
            <textarea name="questions" defaultValue={questionsToText(config)} rows={6} />
          </Field>
          <label className="check-row">
            <input type="checkbox" name="enabled" defaultChecked={config?.enabled ?? true} />
            <span>Modulo attivo</span>
          </label>
          <div className="field">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
          </div>
        </form>
      </Card>

      <Card
        title="Canali"
        description="Sblocco dopo il modulo, canale CHIAMATI e canali Admin/Owner."
        actions={
          <form action={syncAssistanceChannelsAction}>
            <button type="submit" className="btn sm primary">
              Applica permessi
            </button>
          </form>
        }
      >
        <div className="kv">
          <div>Sbloccati dal modulo</div>
          <div className="small">
            {(config?.assistanceChannelIds ?? []).length > 0
              ? (config?.assistanceChannelIds ?? []).join(", ")
              : "non configurati"}
          </div>
          <div>CHIAMATI dallo staff</div>
          <div className="small">{config?.calledChannelId ?? "non configurato"}</div>
          <div>Assistenza Admin</div>
          <div className="small">{config?.adminChannelId ?? "non configurato"}</div>
          <div>Assistenza Owner</div>
          <div className="small">{config?.ownerChannelId ?? "non configurato"}</div>
        </div>
        <p className="muted small" style={{ marginTop: 10 }}>
          “Applica permessi” imposta: canali assistenza e CHIAMATI visibili allo staff, CHIAMATI nascosto ai ruoli base e
          aperto solo agli utenti chiamati; Admin/Owner visibili esclusivamente ai ruoli configurati.
        </p>
      </Card>

      <Card
        title="Chiamati dallo staff"
        description="Accesso al canale CHIAMATI concesso singolarmente, dopo tag su Discord o chiamata in gioco."
      >
        <form action={callUserAction} className="form-grid">
          <Field label="Discord ID">
            <input type="text" name="discordId" placeholder="123456789012345678" required />
          </Field>
          <Field label="Tipo di chiamata">
            <select name="reason" defaultValue="DISCORD">
              {Object.entries(ASSISTANCE_CALL_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nota" span>
            <input type="text" name="note" placeholder="es. chiamato per verifica in gioco" />
          </Field>
          <div className="field">
            <button type="submit" className="btn primary">
              Chiama nel canale
            </button>
          </div>
        </form>
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data">
            <thead>
              <tr>
                <th>Utente</th>
                <th>Discord ID</th>
                <th>Motivo</th>
                <th>Nota</th>
                <th>Chiamato da</th>
                <th>Data</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {called.length === 0 ? (
                <tr>
                  <td colSpan={7} className="small muted">
                    Nessun utente chiamato al momento.
                  </td>
                </tr>
              ) : (
                called.map((access) => (
                  <tr key={access.id}>
                    <td className="small">{access.discordTag ?? "—"}</td>
                    <td className="mono-cell small">{access.discordId}</td>
                    <td className="small">{ASSISTANCE_CALL_REASONS[access.reason] ?? access.reason}</td>
                    <td className="small muted">{access.note ?? "—"}</td>
                    <td className="small muted">{access.grantedByTag ?? "—"}</td>
                    <td className="num">{formatDateTime(access.createdAt)}</td>
                    <td>
                      <form action={revokeCalledAccessAction}>
                        <input type="hidden" name="accessId" value={access.id} />
                        <button type="submit" className="btn sm ghost">
                          Revoca
                        </button>
                      </form>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Richieste"
        description={`${requests.length} richieste visualizzate · operatore autorizzato: ${roleName(config?.staffRoleId)}`}
        actions={
          <form method="get" className="inline-form">
            <select name="status" defaultValue={view} aria-label="Filtro stato">
              <option value="active">Attive</option>
              <option value="closed">Chiuse</option>
              <option value="all">Tutte</option>
              <option value="PENDING">In attesa</option>
              <option value="IN_PROGRESS">In lavorazione</option>
              <option value="WAITING_INFO">In attesa informazioni</option>
            </select>
            <input type="search" name="q" defaultValue={search} placeholder="Numero o utente" style={{ width: 160 }} />
            <button type="submit" className="btn sm">
              Filtra
            </button>
          </form>
        }
        tight
      >
        {requests.length === 0 ? (
          <Empty>Nessuna richiesta con questi filtri.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Proprietario</th>
                  <th>Discord ID</th>
                  <th>Nome IC</th>
                  <th>Nome Steam</th>
                  <th>Motivo</th>
                  <th>Clip</th>
                  <th>Staff</th>
                  <th>Stato</th>
                  <th>Apertura</th>
                  <th>Chiusura</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td className="mono-cell">{requestNumber(request.number)}</td>
                    <td className="small">{request.discordTag}</td>
                    <td className="mono-cell small">{request.discordId}</td>
                    <td className="small">{request.icName || "—"}</td>
                    <td className="small">{request.steamName || "—"}</td>
                    <td className="small" title={request.reason}>
                      {request.reason.length > 60 ? `${request.reason.slice(0, 60)}…` : request.reason || "—"}
                    </td>
                    <td className="small">{request.hasClip ? "Sì" : "No"}</td>
                    <td className="small muted">{request.staffTag ?? "—"}</td>
                    <td>
                      <Badge tone={statusTone(request.status)}>{STATUS_LABELS[request.status] ?? request.status}</Badge>
                      {!request.delivered ? (
                        <div className="small" style={{ marginTop: 4 }}>
                          <Badge tone="danger">non consegnata</Badge>
                        </div>
                      ) : null}
                    </td>
                    <td className="num">{formatDateTime(request.createdAt)}</td>
                    <td className="num">{formatDateTime(request.closedAt)}</td>
                    <td>
                      <div className="row">
                        {!request.delivered ? (
                          <form action={retryAssistanceDeliveryAction}>
                            <input type="hidden" name="requestId" value={request.id} />
                            <button type="submit" className="btn sm">
                              Reinvia
                            </button>
                          </form>
                        ) : null}
                        {request.status !== "CLOSED" && !request.staffId ? (
                          <form action={claimAssistanceAction}>
                            <input type="hidden" name="requestId" value={request.id} />
                            <button type="submit" className="btn sm ghost">
                              Prendi in carico
                            </button>
                          </form>
                        ) : null}
                        {request.status !== "CLOSED" ? (
                          <form action={closeAssistanceAction}>
                            <input type="hidden" name="requestId" value={request.id} />
                            <input type="hidden" name="reason" value="Chiusa dal pannello" />
                            <button type="submit" className="btn sm ghost">
                              Chiudi
                            </button>
                          </form>
                        ) : null}
                      </div>
                      {!request.delivered && request.deliveryError ? (
                        <div className="small muted" style={{ marginTop: 4 }}>
                          {request.deliveryError.slice(0, 120)}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Storico operazioni" description="Aperture, prese in carico, richieste informazioni e chiusure." tight>
        {events.length === 0 ? (
          <Empty>Nessuna operazione registrata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Operazione</th>
                  <th>Operatore</th>
                  <th>Dettaglio</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td className="num">{formatDateTime(event.createdAt)}</td>
                    <td className="small">{event.type}</td>
                    <td className="small muted">{event.actorTag ?? "—"}</td>
                    <td className="small muted">{event.detail.slice(0, 120)}</td>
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
