import Link from "next/link";
import { PageHeader, Card, Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { HUB_CHANNEL_ID, readHubTemplate } from "@/lib/hub-template";
import { hasPermission } from "@/lib/permissions";
import { formatDateTime, TICKET_STATUS_LABELS } from "@/lib/format";
import { hubTicketCategoryIds } from "@/server/hub-access";
import {
  HUB_PAGE_SIZE, hubPlayerSummary, listHubNotifications, listHubTickets, personalTickets, searchHubPlayers,
} from "@/server/hub-records";
import { resolveWebHubActor } from "@/server/hub-web";
import { callHubUserAction, claimHubTicketAction, closeHubTicketAction, rateHubTicketAction, readHubNotificationAction } from "./actions";
import { PanelStudio } from "./panel-studio";

export const dynamic = "force-dynamic";
const results: Record<string, string> = {
  OK: "Operazione completata.", CONFLICT: "Operazione già registrata o pratica non più disponibile.", DENIED: "Pratica non accessibile.",
  DUPLICATE: "È già presente una valutazione per questa pratica.", RETRY: "La pratica è stata aggiornata. Riprova.", QUEUED: "Operazione accodata. Il bot verificherà di nuovo le autorizzazioni prima di eseguirla.",
};

export default async function HubAdminPage({ searchParams }: { searchParams: Promise<{ q?: string; result?: string; page?: string }> }) {
  const user = await requireUser();
  const params = await searchParams;
  const guildId = process.env.DISCORD_GUILD_ID ?? "";
  const offset = params.page && /^\d{1,3}$/.test(params.page) ? Math.min(Number(params.page), 100) : 0;
  const canConfigure = hasPermission(user.permissions, "hub.configure");
  const [config, actor, legacy] = await Promise.all([
    canConfigure ? db.hubPanel.findUnique({ where: { guildId } }) : null,
    resolveWebHubActor(user),
    canConfigure ? db.hubLegacyMessage.groupBy({ by: ["source"], where: { guildId }, _count: { _all: true } }) : [],
  ]);
  const template = readHubTemplate(config?.template);
  const permissions = actor?.permissions ?? new Set<string>();
  const [view, claim, close] = actor ? await Promise.all([
    hubTicketCategoryIds(actor, "view"), hubTicketCategoryIds(actor, "claim"), hubTicketCategoryIds(actor, "close"),
  ]) : [[], [], []];
  const [summary, mine, notices, tickets, players, assistance, calls, feedback] = await Promise.all([
    user.discordId ? hubPlayerSummary(user.discordId) : null,
    user.discordId ? listHubTickets(personalTickets(user.discordId), offset) : [],
    user.discordId ? listHubNotifications(user.discordId, offset, false) : [],
    view.length ? listHubTickets({ categoryId: { in: view }, status: { notIn: ["CLOSED", "RESOLVED"] } }, offset) : [],
    actor && params.q ? searchHubPlayers(actor, params.q) : [],
    permissions.has("hub.assistance.view") ? db.assistanceRequest.findMany({
      where: { status: { not: "CLOSED" } }, orderBy: { createdAt: "desc" }, take: HUB_PAGE_SIZE,
      select: { number: true, status: true, createdAt: true },
    }) : [],
    permissions.has("hub.convocations.manage") ? db.assistanceAccess.findMany({
      where: { active: true }, orderBy: { createdAt: "desc" }, take: HUB_PAGE_SIZE,
      select: { id: true, discordTag: true, createdAt: true },
    }) : [],
    permissions.has("hub.feedback.view") && view.length ? db.hubTicketFeedback.groupBy({
      by: ["rating"], where: { categoryId: { in: view } }, _count: { _all: true }, orderBy: { rating: "asc" },
    }) : [],
  ]);
  const actionable = claim.length ? new Set((await db.ticket.findMany({
    where: { id: { in: tickets.map((ticket) => ticket.id) }, ownerId: { not: actor?.discordId ?? "" }, categoryId: { in: claim }, assignedToId: null, assignedToTag: null }, select: { id: true },
  })).map((row) => row.id)) : new Set<string>();
  const closable = close.length ? new Set((await db.ticket.findMany({
    where: { id: { in: tickets.map((ticket) => ticket.id) }, ownerId: { not: actor?.discordId ?? "" }, categoryId: { in: close } }, select: { id: true },
  })).map((row) => row.id)) : new Set<string>();
  return <>
    <PageHeader title="Riverside Hub Management" description="Le pratiche e le notifiche qui provengono dallo stesso database di Discord." />
    {params.result && results[params.result] ? <Notice>{results[params.result]}</Notice> : null}
    {canConfigure ? <>
      <PanelStudio key={config?.version ?? 0} initial={template} channel={config?.channelId ?? HUB_CHANNEL_ID}
        version={config?.version ?? 0} publishedVersion={config?.publishedVersion ?? null}
        status={config?.syncStatus ?? "DRAFT"} error={config?.syncError}
        messageUrl={config?.messageId ? `https://discord.com/channels/${guildId}/${config.channelId}/${config.messageId}` : null} />
      <p className="muted small hub-legacy">Riferimenti legacy indicizzati: {legacy.reduce((sum, row) => sum + row._count._all, 0)}. <Link className="link" href="/admin/roles">Ruoli e permessi Hub</Link></p>
    </> : null}

    {summary ? <Card title="My Riverside">
      <p>Ticket aperti: {summary.tickets} · Richieste assistenza: {summary.requests} · Convocazioni attive: {summary.calls} · Notifiche non lette: {summary.unread}</p>
      {mine.slice(0, HUB_PAGE_SIZE).map((ticket) => <div key={ticket.id} className="row">
        <strong>#{ticket.number} · {ticket.category.label}</strong><span>{TICKET_STATUS_LABELS[ticket.status]}</span>
        {ticket.status === "CLOSED" && !ticket.hubFeedback ? <form action={rateHubTicketAction} className="row">
          <input type="hidden" name="ticketId" value={ticket.id} />
          <select aria-label="Voto" name="rating">{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
          <input aria-label="Nota facoltativa" name="comment" maxLength={800} placeholder="Nota facoltativa" />
          <button className="btn" type="submit">Valuta</button>
        </form> : null}
      </div>)}
      <h3 id="notifiche">Notifiche</h3>
      {notices.slice(0, HUB_PAGE_SIZE).map((item) => <div key={item.id}>
        <strong>{item.title}</strong> · {formatDateTime(item.createdAt)}<p>{item.body}</p>
        {!item.readAt ? <form action={readHubNotificationAction}>
          <input type="hidden" name="id" value={item.id} />
          <button className="btn" type="submit">Segna come letta</button>
        </form> : null}
      </div>)}
      {summary.unread > 0 ? <form action={readHubNotificationAction}><button className="btn" name="all" value="1" type="submit">Segna tutte come lette</button></form> : null}
    </Card> : <Card title="My Riverside"><p>Collega il tuo account Discord per visualizzare le pratiche personali.</p></Card>}

    {permissions.has("hub.tickets.view") ? <Card title="Staff Control · Ticket">
      {tickets.length === 0 ? <p>Nessun ticket attivo nei reparti autorizzati.</p> : null}
      {tickets.slice(0, HUB_PAGE_SIZE).map((ticket) => <div className="row" key={ticket.id}>
        <strong>#{ticket.number} · {ticket.category.label}</strong><span>{TICKET_STATUS_LABELS[ticket.status]} · {ticket.assignedToTag ?? "Non assegnato"}</span>
        {actionable.has(ticket.id) ? <form action={claimHubTicketAction}>
          <input type="hidden" name="ticketId" value={ticket.id} />
          <button className="btn" type="submit">Prendi in carico</button>
        </form> : null}
        {closable.has(ticket.id) ? <details><summary>Chiudi ticket</summary>
          <form action={closeHubTicketAction}>
            <input type="hidden" name="ticketId" value={ticket.id} />
            <label>Motivo<input name="reason" maxLength={300} required /></label>
            <button type="submit" className="btn">Conferma chiusura</button>
          </form>
        </details> : null}
      </div>)}
    </Card> : null}
    {permissions.has("hub.players.search") ? <Card title="Ricerca giocatore">
      <form className="row"><input name="q" defaultValue={params.q} aria-label="Ricerca giocatore" placeholder="Username, Discord ID, Steam, personaggio o pratica" maxLength={100} /><button className="btn">Cerca</button></form>
      {players.map((player) => <p key={player.discordId ?? `${player.icFirstName}-${player.icLastName}`}>
        <strong>{player.discordUsername ?? "Profilo"}</strong> · {player.discordId ?? "—"} · {player.icFirstName} {player.icLastName} · {player.whitelistStatus}
      </p>)}
    </Card> : null}
    {permissions.has("hub.assistance.view") ? <Card title="Richieste di assistenza aperte">{assistance.map((item) =>
      <p key={item.number}>#{item.number} · {item.status} · {formatDateTime(item.createdAt)}</p>)}</Card> : null}
    {permissions.has("hub.convocations.manage") ? <Card title="Convocazioni">
      <form className="form-grid" action={callHubUserAction}>
        <label>Discord ID<input name="discordId" required maxLength={20} /></label>
        <label>Motivazione pubblica<textarea name="reason" required maxLength={400} /></label>
        <button className="btn" type="submit">Convoca adesso</button>
      </form>
      {calls.map((call) => <p key={call.id}>{call.discordTag ?? "Giocatore"} · {formatDateTime(call.createdAt)}</p>)}
    </Card> : null}
    {permissions.has("hub.feedback.view") ? <Card title="Feedback dei reparti autorizzati">
      {feedback.length ? feedback.map((row) => <p key={row.rating}>{row.rating}/5 · {row._count._all} valutazioni</p>) : <p>Nessuna valutazione.</p>}
    </Card> : null}
    <div className="row">
      {offset > 0 ? <Link className="btn" href={`/admin/hub?page=${offset - 1}`}>Pagina precedente</Link> : null}
      {[mine, notices, tickets].some((rows) => rows.length > HUB_PAGE_SIZE) && offset < 100
        ? <Link className="btn" href={`/admin/hub?page=${offset + 1}`}>Pagina successiva</Link> : null}
    </div>
  </>;
}
