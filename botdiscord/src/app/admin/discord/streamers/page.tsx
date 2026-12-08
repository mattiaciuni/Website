import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, Notice, PageHeader } from "@/components/ui";
import { formatDateTime, relativeTime } from "@/lib/format";
import {
  addStreamerAction,
  checkStreamsAction,
  deleteStreamerAction,
  saveStreamConfigAction,
  toggleStreamerAction,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function StreamersPage() {
  await requireUser("discord.streamers");
  const [config, streamers, live, sessions] = await Promise.all([
    db.streamConfig.findUnique({ where: { id: "main" } }),
    db.streamer.findMany({ orderBy: { displayName: "asc" } }),
    db.streamSession.findMany({ where: { endedAt: null }, include: { streamer: true } }),
    db.streamSession.findMany({ include: { streamer: true }, orderBy: { startedAt: "desc" }, take: 10 }),
  ]);
  if (!config) notFound();

  const twitchConfigured = Boolean(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);

  return (
    <>
      <PageHeader
        title="Streamer e notifiche live"
        description="Registro streamer autorizzati, verifica account e notifiche automatiche delle dirette Twitch."
        actions={
          <form action={checkStreamsAction}>
            <button type="submit" className="btn">
              Controlla live ora
            </button>
          </form>
        }
      />

      {!twitchConfigured ? (
        <Notice tone="warn">
          Credenziali Twitch non configurate: imposta TWITCH_CLIENT_ID e TWITCH_CLIENT_SECRET nel file .env del bot per attivare
          il rilevamento delle dirette.
        </Notice>
      ) : null}

      <div className="grid cols-2">
        <Card title="Live in corso" tight>
          {live.length === 0 ? (
            <Empty>Nessuna diretta attiva rilevata.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Streamer</th>
                    <th>Titolo</th>
                    <th>Categoria</th>
                    <th>Inizio</th>
                  </tr>
                </thead>
                <tbody>
                  {live.map((session) => (
                    <tr key={session.id}>
                      <td>{session.streamer.displayName}</td>
                      <td className="small">{session.title}</td>
                      <td className="small muted">{session.gameName ?? "—"}</td>
                      <td className="num">{relativeTime(session.startedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Ultime sessioni" tight>
          {sessions.length === 0 ? (
            <Empty>Nessuna sessione registrata.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Streamer</th>
                    <th>Inizio</th>
                    <th>Fine</th>
                    <th>Notifica</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => (
                    <tr key={session.id}>
                      <td>{session.streamer.displayName}</td>
                      <td className="num">{formatDateTime(session.startedAt)}</td>
                      <td className="num">{session.endedAt ? formatDateTime(session.endedAt) : "in corso"}</td>
                      <td>
                        <Badge tone={session.messageId ? "ok" : "neutral"}>{session.messageId ? "inviata" : "assente"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card title="Streamer registrati" tight>
        {streamers.length === 0 ? (
          <Empty>Nessuno streamer registrato.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Nome</th>
                  <th>Discord ID</th>
                  <th>Twitch</th>
                  <th>Canali</th>
                  <th>Verifica</th>
                  <th>Stato</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {streamers.map((streamer) => (
                  <tr key={streamer.id}>
                    <td>{streamer.displayName}</td>
                    <td className="mono-cell">{streamer.discordId}</td>
                    <td className="mono-cell">{streamer.twitchLogin ?? "—"}</td>
                    <td className="small muted">
                      {[streamer.youtubeUrl ? "YouTube" : null, streamer.tiktokUrl ? "TikTok" : null].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td>
                      <Badge tone={streamer.verified ? "ok" : "warn"}>{streamer.verified ? "Verificato" : "Da verificare"}</Badge>
                    </td>
                    <td>
                      <Badge tone={streamer.enabled ? "ok" : "neutral"}>{streamer.enabled ? "Attivo" : "Disattivo"}</Badge>
                    </td>
                    <td className="actions">
                      <form action={toggleStreamerAction}>
                        <input type="hidden" name="id" value={streamer.id} />
                        <input type="hidden" name="field" value="verified" />
                        <button type="submit" className="btn sm">
                          {streamer.verified ? "Revoca verifica" : "Verifica"}
                        </button>
                      </form>
                      <form action={toggleStreamerAction}>
                        <input type="hidden" name="id" value={streamer.id} />
                        <input type="hidden" name="field" value="enabled" />
                        <button type="submit" className="btn sm">
                          {streamer.enabled ? "Disattiva" : "Attiva"}
                        </button>
                      </form>
                      <form action={deleteStreamerAction}>
                        <input type="hidden" name="id" value={streamer.id} />
                        <button type="submit" className="btn sm danger">
                          Rimuovi
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <details className="disclosure">
        <summary>Nuovo streamer</summary>
        <div className="disclosure-body">
          <form action={addStreamerAction} className="form-grid">
            <Field label="Discord ID">
              <input type="text" name="discordId" placeholder="123456789012345678" required />
            </Field>
            <Field label="Nome streamer">
              <input type="text" name="displayName" required />
            </Field>
            <Field label="Login Twitch" hint="Solo il nome canale, es. riverside_rp">
              <input type="text" name="twitchLogin" />
            </Field>
            <Field label="ID ruolo streamer">
              <input type="text" name="roleId" />
            </Field>
            <Field label="Canale YouTube">
              <input type="url" name="youtubeUrl" />
            </Field>
            <Field label="Profilo TikTok">
              <input type="url" name="tiktokUrl" />
            </Field>
            <Field label="Note" span>
              <input type="text" name="notes" />
            </Field>
            <div className="form-actions span-2">
              <button type="submit" className="btn primary">
                Registra streamer
              </button>
              <span className="muted small">La verifica account va confermata manualmente dopo il controllo dati.</span>
            </div>
          </form>
        </div>
      </details>

      <Card title="Configurazione notifiche" description="Canale, intervallo di controllo e contenuto degli embed.">
        <form action={saveStreamConfigAction} className="form-grid">
          <Field label="Canale notifiche">
            <input type="text" name="channelId" defaultValue={config.channelId ?? ""} />
          </Field>
          <Field label="Intervallo controllo (secondi)" hint="Minimo 30 secondi; rispetta i rate limit Twitch.">
            <input type="number" name="pollInterval" min={30} defaultValue={config.pollInterval} />
          </Field>
          <Field label="Titolo embed" hint="Variabile {streamer}.">
            <input type="text" name="titleTemplate" defaultValue={config.titleTemplate} />
          </Field>
          <Field label="Testo embed" hint="Variabili: {streamer}, {game}, {title}.">
            <input type="text" name="message" defaultValue={config.message} />
          </Field>
          <Field label="Ruolo da menzionare">
            <input type="text" name="mentionRoleId" defaultValue={config.mentionRoleId ?? ""} />
          </Field>
          <div className="field">
            <label>Opzioni</label>
            <label className="checkbox">
              <input type="checkbox" name="enabled" defaultChecked={config.enabled} /> Notifiche attive
            </label>
            <label className="checkbox">
              <input type="checkbox" name="showThumbnail" defaultChecked={config.showThumbnail} /> Mostra anteprima
            </label>
          </div>
          <div className="form-actions span-2">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
