import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { formatDateTime, PRIORITY_LABELS, TICKET_STATUS_LABELS, truncate } from "@/lib/format";
import { parseFields } from "@/lib/discord-types";
import { closeTicketAction, reopenTicketAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser("discord.tickets");
  const { id } = await params;
  const ticket = await db.ticket.findUnique({
    where: { id },
    include: { category: true, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!ticket) notFound();

  const fields = parseFields(ticket.category.formFields);
  const formData = (ticket.formData as { answers?: Record<string, string> } | null)?.answers ?? {};

  return (
    <>
      <PageHeader
        title={`Ticket #${String(ticket.number).padStart(4, "0")} · ${ticket.category.label}`}
        description={ticket.category.description || undefined}
        actions={
          <>
            <Link href="/admin/discord/tickets" className="btn">
              Torna ai ticket
            </Link>
            {ticket.status === "CLOSED" ? (
              <form action={reopenTicketAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <button type="submit" className="btn primary">
                  Riapri ticket
                </button>
              </form>
            ) : (
              <form action={closeTicketAction}>
                <input type="hidden" name="ticketId" value={ticket.id} />
                <button type="submit" className="btn danger">
                  Chiudi ticket
                </button>
              </form>
            )}
          </>
        }
      />

      <div className="grid cols-2">
        <Card title="Dati ticket">
          <div className="kv">
            <div>Numero</div>
            <div>#{String(ticket.number).padStart(4, "0")}</div>
            <div>Categoria</div>
            <div>{ticket.category.label}</div>
            <div>Proprietario</div>
            <div className="mono-cell">{ticket.ownerTag} ({ticket.ownerId})</div>
            <div>Operatore</div>
            <div className="mono-cell">{ticket.assignedToTag ?? "Non assegnato"}</div>
            <div>Stato</div>
            <div>
              <Badge tone={ticket.status === "CLOSED" ? "neutral" : "accent"}>{TICKET_STATUS_LABELS[ticket.status]}</Badge>
            </div>
            <div>Priorità</div>
            <div>{PRIORITY_LABELS[ticket.priority]}</div>
            <div>Motivo</div>
            <div>{ticket.reason ?? "—"}</div>
            <div>Apertura</div>
            <div>{formatDateTime(ticket.createdAt)}</div>
            <div>Ultima risposta</div>
            <div>{formatDateTime(ticket.lastActivityAt)}</div>
            <div>Chiusura</div>
            <div>{ticket.closedAt ? `${formatDateTime(ticket.closedAt)} · ${ticket.closedById ?? "sistema"}` : "—"}</div>
            <div>Canale Discord</div>
            <div className="mono-cell">{ticket.channelId ?? "—"}</div>
          </div>
        </Card>

        <Card title="Modulo compilato">
          {fields.length === 0 ? (
            <Empty>Questa categoria non prevede campi aggiuntivi.</Empty>
          ) : (
            <div className="kv">
              {fields.map((field) => (
                <div key={field.key} style={{ display: "contents" }}>
                  <div>{field.label}</div>
                  <div style={{ whiteSpace: "pre-wrap" }}>{formData[field.key] || "—"}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card title="Storico operazioni" tight>
        {ticket.events.length === 0 ? (
          <Empty>Nessuna operazione registrata.</Empty>
        ) : (
          <ul className="timeline" style={{ padding: "14px" }}>
            {ticket.events.map((event) => (
              <li key={event.id}>
                <div>
                  <strong>{event.type}</strong> · {event.detail}
                </div>
                <div className="when">
                  {event.actorTag ?? "sistema"} · {formatDateTime(event.createdAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Trascrizione" description="Anteprima non eseguibile della conversazione archiviata.">
        {ticket.transcriptHtml ? (
          <iframe
            className="transcript-frame"
            sandbox=""
            title={`Trascrizione ticket ${ticket.number}`}
            srcDoc={ticket.transcriptHtml}
          />
        ) : (
          <Empty>{truncate("Nessuna trascrizione disponibile: il ticket non è ancora stato chiuso.", 80)}</Empty>
        )}
      </Card>
    </>
  );
}
