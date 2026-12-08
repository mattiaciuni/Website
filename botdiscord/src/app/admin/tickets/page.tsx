import Link from "next/link";
import { TicketPriority, TicketStatus, type Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { Badge, Card, Empty, Field, PageHeader, RegistryPagination, Stat } from "@/components/ui";
import { DialogTrigger, SubmitButton } from "@/components/registry-controls";
import { formatDateTime, PRIORITY_LABELS, relativeTime, TICKET_STATUS_LABELS } from "@/lib/format";
import { ticketScope } from "@/server/ticket-access";
import { claimTicketAction, closeTicketAction } from "./actions";

export const dynamic = "force-dynamic";

function statusTone(status: string): "ok" | "warn" | "danger" | "accent" | "neutral" {
  if (status === "OPEN") return "accent";
  if (status === "IN_PROGRESS" || status === "WAITING_STAFF" || status === "WAITING_USER") return "warn";
  if (status === "RESOLVED") return "ok";
  return "neutral";
}

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; status?: string; priority?: string; q?: string; page?: string }>;
}) {
  const user = await requireUser("discord.tickets.view");
  const params = await searchParams;
  const scope = await ticketScope(user);

  const where: Prisma.TicketWhereInput = {};
  if (!scope.all) where.categoryId = { in: scope.categoryIds };
  if (params.category) where.category = { key: params.category };
  const statuses = Object.values(TicketStatus);
  const priorities = Object.values(TicketPriority);
  const selectedStatus = statuses.find((status) => status === params.status);
  const selectedPriority = priorities.find((priority) => priority === params.priority);
  if (selectedStatus) where.status = selectedStatus;
  if (selectedPriority) where.priority = selectedPriority;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  if (q) {
    where.OR = [
      { ownerTag: { contains: q, mode: "insensitive" } },
      { assignedToTag: { contains: q, mode: "insensitive" } },
      ...(/^#?\d{1,9}$/.test(q) ? [{ number: Number(q.replace("#", "")) }] : []),
    ];
  }

  const [total, categories, counts] = await Promise.all([
    db.ticket.count({ where }),
    db.ticketCategory.findMany({ where: scope.all ? undefined : { id: { in: scope.categoryIds } }, orderBy: { position: "asc" } }),
    db.ticket.groupBy({ by: ["status"], _count: { _all: true }, where: { categoryId: scope.all ? undefined : { in: scope.categoryIds } } }),
  ]);
  const pageSize = 40;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const tickets = await db.ticket.findMany({
    where, orderBy: [{ lastActivityAt: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize, include: { category: true },
  });
  const base = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string" && Boolean(entry[1])));
  base.delete("page");

  const countOf = (status: string): number => counts.find((row) => row.status === status)?._count._all ?? 0;
  const canClaim = hasPermission(user.permissions, "discord.tickets.claim");
  const canClose = hasPermission(user.permissions, "discord.tickets.close");

  return (
    <>
      <PageHeader
        title="Ticket"
        description="Richieste Discord nei reparti a cui hai accesso."
      />

      <div className="stats-strip">
        <Stat label="Aperti" value={countOf("OPEN")} />
        <Stat label="In lavorazione" value={countOf("IN_PROGRESS")} />
        <Stat label="In attesa" value={countOf("WAITING_USER") + countOf("WAITING_STAFF")} />
        <Stat label="Risultati correnti" value={total} />
      </div>

      <form className="registry-toolbar" action="/admin/tickets">
        <Field label="Ricerca"><input name="q" type="search" defaultValue={q} placeholder="Numero, utente o operatore" /></Field>
        <Field label="Categoria"><select name="category" defaultValue={params.category ?? ""}><option value="">Tutte</option>
          {categories.map((category) => <option key={category.id} value={category.key}>{category.label}</option>)}
        </select></Field>
        <Field label="Stato"><select name="status" defaultValue={selectedStatus ?? ""}><option value="">Tutti</option>
          {statuses.map((status) => <option key={status} value={status}>{TICKET_STATUS_LABELS[status]}</option>)}
        </select></Field>
        <Field label="Priorità"><select name="priority" defaultValue={selectedPriority ?? ""}><option value="">Tutte</option>
          {priorities.map((priority) => <option key={priority} value={priority}>{PRIORITY_LABELS[priority]}</option>)}
        </select></Field>
        <button className="btn primary" type="submit">Cerca</button>
        {base.size ? <Link className="btn ghost" href="/admin/tickets">Azzera</Link> : null}
      </form>

      <Card title="Elenco ticket" tight>
        {tickets.length === 0 ? (
          <Empty>Nessun ticket con questi filtri (o nessuna categoria autorizzata).</Empty>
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
                  <th>Apertura</th>
                  <th>Ultima attività</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {tickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td className="mono-cell">#{String(ticket.number).padStart(4, "0")}</td>
                    <td>{ticket.category.label}</td>
                    <td className="small">{ticket.ownerTag}</td>
                    <td className="small muted">{ticket.assignedToTag ?? "—"}</td>
                    <td>
                      <Badge tone={statusTone(ticket.status)}>{TICKET_STATUS_LABELS[ticket.status] ?? ticket.status}</Badge>
                    </td>
                    <td className="small">{PRIORITY_LABELS[ticket.priority] ?? ticket.priority}</td>
                    <td className="num">{formatDateTime(ticket.createdAt)}</td>
                    <td className="num">{relativeTime(ticket.lastActivityAt)}</td>
                    <td>
                      <div className="row">
                        <Link href={`/admin/discord/tickets/${ticket.id}`} className="btn sm">
                          Apri
                        </Link>
                        {canClaim && ticket.status !== "CLOSED" && !ticket.assignedToId ? (
                          <form action={claimTicketAction}>
                            <input type="hidden" name="ticketId" value={ticket.id} />
                            <button type="submit" className="btn sm ghost">
                              Prendi in carico
                            </button>
                          </form>
                        ) : null}
                        {canClose && ticket.status !== "CLOSED" ? (
                          <DialogTrigger className="btn ghost sm" label="Chiudi" title={`Chiudi ticket #${String(ticket.number).padStart(4, "0")}`}>
                            <p>Il ticket verrà chiuso e il canale Discord archiviato. La trascrizione resterà disponibile.</p>
                            <form action={closeTicketAction} className="form-grid" style={{ marginTop: 12 }}>
                            <input type="hidden" name="ticketId" value={ticket.id} />
                              <Field label="Motivo" span><input name="reason" type="text" defaultValue="Chiuso dal pannello" /></Field>
                              <div><SubmitButton>Conferma chiusura</SubmitButton></div>
                            </form>
                          </DialogTrigger>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <RegistryPagination page={page} pages={pages} total={total} href={(next) => {
          const query = new URLSearchParams(base); query.set("page", String(next)); return `/admin/tickets?${query}`;
        }} />
      </Card>
    </>
  );
}
