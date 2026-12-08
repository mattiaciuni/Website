import Link from "next/link";
import { Download, SlidersHorizontal } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, PageHeader, RegistryPagination } from "@/components/ui";
import { CopyableId, DialogTrigger, RefreshButton } from "@/components/registry-controls";
import { formatDateTime, LOG_TYPE_LABELS } from "@/lib/format";
import { logFilters, redactLogValue } from "@/lib/log-filters";

export const dynamic = "force-dynamic";
const route = "/admin/logs";
const pageSize = 50;
const sources = { SITE: "Sito", DISCORD: "Discord", BOT: "Bot", SYSTEM: "Sistema" } as Record<string, string>;

export default async function LogsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("admin.logs.view");
  const params = await searchParams;
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string" && Boolean(entry[1])));
  query.delete("page");
  const where = logFilters(query);
  const [results, modules, totals] = await Promise.all([
    db.logEntry.count({ where }),
    db.logEntry.groupBy({ by: ["module"], orderBy: { module: "asc" } }),
    db.logEntry.groupBy({ by: ["source"], _count: { _all: true }, orderBy: { source: "asc" } }),
  ]);
  const pages = Math.max(1, Math.ceil(results / pageSize));
  const page = Math.min(pages, Math.max(1, Number.parseInt(params.page ?? "", 10) || 1));
  const logs = await db.logEntry.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize });
  const status = (outcome: string) => <Badge tone={outcome === "ERROR" ? "danger" : outcome === "OK" ? "ok" : "neutral"}>
    {outcome === "ERROR" ? "Errore" : outcome === "OK" ? "Completato" : outcome}
  </Badge>;
  const filters = {
    q: query.get("q"), source: sources[query.get("source") ?? ""], type: LOG_TYPE_LABELS[query.get("type") ?? ""],
    outcome: query.get("outcome"), module: query.get("module"), actor: query.get("actor"), from: query.get("from"), to: query.get("to"),
  };
  const url = (key?: string, value?: string) => {
    const updated = new URLSearchParams(query);
    if (key && value) updated.set(key, value);
    else if (key) updated.delete(key);
    return updated.size ? `${route}?${updated}` : route;
  };
  return <>
    <PageHeader title="Log" description="Eventi di sito, Discord e bot. Registro in sola aggiunta." actions={<>
      <RefreshButton />
      <a className="btn" href={`/api/logs/export${query.size ? `?${query}` : ""}`}><Download size={15} /> Esporta CSV</a>
    </>} />
    <form className="registry-toolbar" action={route}>
      <Field label="Ricerca"><input name="q" type="search" defaultValue={params.q} placeholder="Operazione, utente o ID evento" /></Field>
      <Field label="Origine"><select name="source" defaultValue={params.source ?? ""}><option value="">Tutte</option>
        {[...new Set([...Object.keys(sources), ...totals.map((entry) => entry.source)])].map((source) => <option key={source} value={source}>{sources[source] ?? source}</option>)}
      </select></Field>
      <Field label="Esito"><select name="outcome" defaultValue={params.outcome ?? ""}><option value="">Tutti</option><option value="OK">Completato</option><option value="ERROR">Errore</option></select></Field>
      <details className="menu-popover filter-menu">
        <summary className="btn"><SlidersHorizontal size={15} /> Filtri e periodo</summary>
        <div className="menu-content filter-content form-grid">
          <Field label="Tipo"><select name="type" defaultValue={params.type ?? ""}><option value="">Tutti</option>
            {Object.entries(LOG_TYPE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></Field>
          <Field label="Modulo"><select name="module" defaultValue={params.module ?? ""}><option value="">Tutti</option>
            {modules.map((entry) => <option key={entry.module}>{entry.module}</option>)}
          </select></Field>
          <Field label="Operatore" span><input name="actor" type="text" defaultValue={params.actor} /></Field>
          <Field label="Dal"><input type="date" name="from" defaultValue={params.from} /></Field>
          <Field label="Al"><input type="date" name="to" defaultValue={params.to} /></Field>
          <button type="submit" className="btn primary span-2">Applica filtri</button>
        </div>
      </details>
      <button className="btn primary" type="submit">Cerca</button>
    </form>
    {Object.values(filters).some(Boolean) ? <div className="row active-filters" aria-label="Filtri applicati">
      {Object.entries(filters).filter(([, label]) => Boolean(label)).map(([key, label]) => <Link className="btn sm" href={url(key)} key={key} aria-label={`Rimuovi filtro ${label}`}>{label} ×</Link>)}
      <Link href={route} className="btn ghost sm">Azzera</Link>
    </div> : null}
    <Card title="Eventi" tight>
      {!logs.length ? <Empty>Nessun evento con questi filtri.</Empty> : <div className="table-wrap" role="region" aria-label="Registro eventi" tabIndex={0}>
        <table className="data log-registry">
          <thead><tr><th>Timestamp</th><th>Origine</th><th>Tipo</th><th>Modulo</th><th>Operazione</th><th>Operatore</th><th>Utente</th><th>Esito</th><th>Dettaglio</th></tr></thead>
          <tbody>{logs.map((log) => {
            const description = String(redactLogValue(log.description));
            const metadata = log.meta && typeof log.meta === "object" && !Array.isArray(log.meta) ? log.meta : null;
            const correlationId = typeof metadata?.correlationId === "string" && /^[a-z0-9-]{1,80}$/i.test(metadata.correlationId) ? metadata.correlationId : null;
            return <tr key={log.id}>
              <td><time className="technical-time small" dateTime={log.createdAt.toISOString()}>{formatDateTime(log.createdAt)}</time></td>
              <td>{sources[log.source] ?? log.source}</td><td>{LOG_TYPE_LABELS[log.type] ?? log.type}</td>
              <td className="mono-cell">{log.module}</td><td>{log.action}</td>
              <td>{log.actorTag ?? "—"}</td><td>{log.targetTag ?? log.targetId ?? "—"}</td><td>{status(log.outcome)}</td>
              <td><DialogTrigger label="Dettagli" title={log.action} className="btn ghost sm" drawer>
                <dl className="inspect-list">
                  <dt>ID evento</dt><dd><CopyableId value={log.eventId} /></dd>
                  <dt>Timestamp</dt><dd><code>{log.createdAt.toISOString()}</code></dd>
                  <dt>Origine</dt><dd>{sources[log.source] ?? log.source}</dd>
                  <dt>Modulo</dt><dd>{log.module}</dd>
                  <dt>Operatore</dt><dd>{log.actorTag ?? "—"}{log.actorId ? <CopyableId value={log.actorId} /> : null}</dd>
                  <dt>Utente</dt><dd>{log.targetTag ?? "—"}{log.targetId ? <CopyableId value={log.targetId} /> : null}</dd>
                  <dt>Esito</dt><dd>{status(log.outcome)}</dd>
                  {correlationId ? <><dt>Correlation ID</dt><dd><CopyableId value={correlationId} /></dd></> : null}
                </dl>
                <p className="inspect-description">{description}</p>
                {[["Stato precedente", log.before], ["Stato successivo", log.after]].map(([label, value]) => value != null
                  ? <details className="disclosure" key={String(label)}><summary>{String(label)}</summary><pre className="json-view">{JSON.stringify(redactLogValue(value), null, 2)}</pre></details> : null)}
              </DialogTrigger><p className="log-preview small muted">{description}</p></td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
      <RegistryPagination page={page} pages={pages} total={results} href={(next) => url("page", String(next))} />
    </Card>
  </>;
}
