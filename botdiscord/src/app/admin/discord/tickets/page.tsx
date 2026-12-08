import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, Notice, PageHeader } from "@/components/ui";
import { fieldsToText, reasonsToText } from "@/lib/forms";
import { parseFields, parseReasons } from "@/lib/discord-types";
import {
  formatDateTime,
  MODULE_KEYS,
  MODULE_LABELS,
  PRIORITY_LABELS,
  relativeTime,
  TICKET_STATUS_LABELS,
  truncate,
} from "@/lib/format";
import { closeTicketAction, deleteCategoryAction, postTicketPanelAction, reopenTicketAction, saveCategoryAction } from "./actions";
import type { TicketCategory, TicketStatus } from "@prisma/client";

export const dynamic = "force-dynamic";

function statusTone(status: string): "ok" | "warn" | "danger" | "accent" | "neutral" {
  if (status === "OPEN") return "accent";
  if (status === "IN_PROGRESS") return "warn";
  if (status === "WAITING_USER" || status === "WAITING_STAFF") return "warn";
  if (status === "RESOLVED") return "ok";
  return "neutral";
}

function CategoryForm({ category, modules }: { category?: TicketCategory; modules: string[] }) {
  const fields = category ? parseFields(category.formFields) : [];
  const reasons = category ? parseReasons(category.reasons) : [];
  return (
    <form action={saveCategoryAction} className="form-grid">
      {category ? <input type="hidden" name="id" value={category.id} /> : null}
      <Field label="Chiave" hint="Identificativo interno (lettere, numeri, underscore).">
        <input type="text" name="key" defaultValue={category?.key ?? ""} placeholder="es. partner" required />
      </Field>
      <Field label="Nome categoria">
        <input type="text" name="label" defaultValue={category?.label ?? ""} required />
      </Field>
      <Field label="Descrizione" span>
        <input type="text" name="description" defaultValue={category?.description ?? ""} />
      </Field>
      <Field label="Modulo collegato">
        <select name="moduleKey" defaultValue={category?.moduleKey ?? "tickets"}>
          {modules.map((moduleKey) => (
            <option key={moduleKey} value={moduleKey}>
              {MODULE_LABELS[moduleKey]?.label ?? moduleKey}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Priorità predefinita">
        <select name="priority" defaultValue={category?.priority ?? "NORMAL"}>
          {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ID canale categoria Discord" hint="Categoria in cui vengono creati i canali ticket.">
        <input type="text" name="parentChannelId" defaultValue={category?.parentChannelId ?? ""} placeholder="123456789012345678" />
      </Field>
      <Field label="Posizione">
        <input type="number" name="position" defaultValue={category?.position ?? 0} />
      </Field>
      <Field label="Ruoli supporto (ID separati da virgola)">
        <input type="text" name="supportRoleIds" defaultValue={(category?.supportRoleIds ?? []).join(", ")} />
      </Field>
      <Field label="Ruoli staff (ID separati da virgola)">
        <input type="text" name="staffRoleIds" defaultValue={(category?.staffRoleIds ?? []).join(", ")} />
      </Field>
      <Field label="Motivazioni" hint="Una per riga: Etichetta | valore" span>
        <textarea name="reasons" defaultValue={reasonsToText(reasons)} placeholder={"Assistenza generale | assistenza_generale"} />
      </Field>
      <Field
        label="Campi del modulo"
        hint="Una per riga: chiave | Etichetta | short/long | si/no. Massimo 5 campi (limite Discord)."
        span
      >
        <textarea name="formFields" defaultValue={fieldsToText(fields)} placeholder={"descrizione | Descrivi la richiesta | long | si"} />
      </Field>
      <Field label="Ticket massimi per utente">
        <input type="number" name="maxOpenPerUser" min={1} defaultValue={category?.maxOpenPerUser ?? 2} />
      </Field>
      <div className="field">
        <label>Opzioni</label>
        <label className="checkbox">
          <input type="checkbox" name="transcription" defaultChecked={category?.transcription ?? true} /> Trascrizione automatica
        </label>
        <label className="checkbox">
          <input type="checkbox" name="enabled" defaultChecked={category?.enabled ?? true} /> Categoria attiva
        </label>
      </div>
      <div className="form-actions span-2">
        <button type="submit" className="btn primary">
          {category ? "Salva categoria" : "Crea categoria"}
        </button>
      </div>
    </form>
  );
}

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await requireUser("discord.tickets");
  const params = await searchParams;
  const view = params.status ?? "active";
  const search = (params.q ?? "").trim();

  const statusFilter: { in: TicketStatus[] } | undefined =
    view === "active"
      ? { in: ["OPEN", "IN_PROGRESS", "WAITING_USER", "WAITING_STAFF", "RESOLVED"] }
      : view === "closed"
        ? { in: ["CLOSED"] }
        : undefined;

  const [tickets, categories, panels] = await Promise.all([
    db.ticket.findMany({
      where: {
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search
          ? {
              OR: [
                { ownerTag: { contains: search, mode: "insensitive" as const } },
                { number: Number.isFinite(Number(search)) ? Number(search) : -1 },
              ],
            }
          : {}),
      },
      include: { category: true },
      orderBy: { lastActivityAt: "desc" },
      take: 100,
    }),
    db.ticketCategory.findMany({ orderBy: [{ position: "asc" }, { label: "asc" }] }),
    db.moduleConfig.findMany({ where: { key: { in: ["tickets"] } } }),
  ]);

  const panelChannelId =
    ((panels[0]?.settings as Record<string, unknown> | null)?.panelChannelId as string | undefined) ?? "";

  return (
    <>
      <PageHeader
        title="Gestione ticket"
        description="Categorie, moduli, pannello di apertura e ticket attivi o archiviati."
        actions={
          <Link href="/admin/discord/logs?type=TICKET" className="btn">
            Log ticket
          </Link>
        }
      />

      <Card title="Pannello di apertura" description="Pubblica o aggiorna il messaggio con il menu delle categorie.">
        <form action={postTicketPanelAction} className="row">
          <div className="field" style={{ maxWidth: 320 }}>
            <label>ID canale Discord</label>
            <input type="text" name="channelId" defaultValue={panelChannelId} placeholder="123456789012345678" required />
          </div>
          <button type="submit" className="btn primary" style={{ marginTop: 18 }}>
            Pubblica pannello
          </button>
        </form>
        <p className="muted small" style={{ marginTop: 10 }}>
          Il bot esegue il comando entro pochi secondi. L&apos;esito è visibile nella coda comandi della dashboard.
        </p>
      </Card>

      <Card
        title="Ticket"
        description={`${tickets.length} ticket visualizzati`}
        actions={
          <form method="get" className="inline-form">
            <select name="status" defaultValue={view} aria-label="Filtro stato">
              <option value="active">Attivi e risolti</option>
              <option value="closed">Chiusi</option>
              <option value="all">Tutti</option>
            </select>
            <input type="search" name="q" defaultValue={search} placeholder="Utente o numero" style={{ width: 160 }} />
            <button type="submit" className="btn sm">
              Filtra
            </button>
          </form>
        }
        tight
      >
        {tickets.length === 0 ? (
          <Empty>Nessun ticket corrisponde ai filtri.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Categoria</th>
                  <th>Proprietario</th>
                  <th>Operatore</th>
                  <th>Stato</th>
                  <th>Priorità</th>
                  <th>Ultima risposta</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td className="num">#{String(ticket.number).padStart(4, "0")}</td>
                    <td>{ticket.category.label}</td>
                    <td className="mono-cell">{ticket.ownerTag}</td>
                    <td className="mono-cell">{ticket.assignedToTag ?? "—"}</td>
                    <td>
                      <Badge tone={statusTone(ticket.status)}>{TICKET_STATUS_LABELS[ticket.status]}</Badge>
                    </td>
                    <td>
                      <Badge tone={ticket.priority === "URGENT" ? "danger" : ticket.priority === "HIGH" ? "warn" : "neutral"}>
                        {PRIORITY_LABELS[ticket.priority]}
                      </Badge>
                    </td>
                    <td className="num">{relativeTime(ticket.lastActivityAt)}</td>
                    <td className="actions">
                      <Link href={`/admin/discord/tickets/${ticket.id}`} className="btn sm">
                        Apri
                      </Link>
                      {ticket.status === "CLOSED" ? (
                        <form action={reopenTicketAction}>
                          <input type="hidden" name="ticketId" value={ticket.id} />
                          <button type="submit" className="btn sm">
                            Riapri
                          </button>
                        </form>
                      ) : (
                        <form action={closeTicketAction}>
                          <input type="hidden" name="ticketId" value={ticket.id} />
                          <button type="submit" className="btn sm danger">
                            Chiudi
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Categorie" description="Ogni categoria definisce canale, ruoli autorizzati, motivazioni e campi del modulo." tight>
        {categories.length === 0 ? (
          <Empty>Nessuna categoria configurata.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Pos.</th>
                  <th>Nome</th>
                  <th>Chiave</th>
                  <th>Modulo</th>
                  <th>Canale</th>
                  <th>Ruoli</th>
                  <th>Campi</th>
                  <th>Stato</th>
                </tr>
              </thead>
              <tbody>
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td className="num">{category.position}</td>
                    <td>{category.label}</td>
                    <td className="mono-cell">{category.key}</td>
                    <td className="small muted">{MODULE_LABELS[category.moduleKey]?.label ?? category.moduleKey}</td>
                    <td className="mono-cell">{category.parentChannelId ?? "—"}</td>
                    <td className="num">{category.supportRoleIds.length + category.staffRoleIds.length}</td>
                    <td className="num">{parseFields(category.formFields).length}</td>
                    <td>
                      <Badge tone={category.enabled ? "ok" : "neutral"}>{category.enabled ? "Attiva" : "Disattiva"}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {categories.map((category) => (
        <details className="disclosure" key={category.id}>
          <summary>
            Modifica categoria · {category.label}
            <span className="muted small" style={{ marginLeft: "auto", marginRight: 10 }}>
              {truncate(category.description || "—", 60)}
            </span>
          </summary>
          <div className="disclosure-body">
            <CategoryForm category={category} modules={MODULE_KEYS} />
            <form action={deleteCategoryAction} style={{ marginTop: 12 }}>
              <input type="hidden" name="id" value={category.id} />
              <button type="submit" className="btn sm danger">
                Elimina categoria
              </button>
            </form>
          </div>
        </details>
      ))}

      <details className="disclosure">
        <summary>Nuova categoria</summary>
        <div className="disclosure-body">
          <Notice>La categoria può essere eliminata solo se non contiene ticket. Il canale Discord è obbligatorio per l&apos;apertura.</Notice>
          <CategoryForm modules={MODULE_KEYS} />
        </div>
      </details>
    </>
  );
}
