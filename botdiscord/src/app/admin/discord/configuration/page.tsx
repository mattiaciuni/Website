import Link from "next/link";
import type {
  BotCommand,
  DiscordChannelSnapshot,
  DiscordGuild,
  DiscordRoleSnapshot,
  HierarchyEntry,
  LogChannelConfig,
  LogEntry,
  MemberCounterConfig,
  TicketCategory,
  TicketPermission,
  WelcomeCardConfig,
  WelcomeConfig,
} from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Empty, Field, Notice, PageHeader, Stat } from "@/components/ui";
import { formatDateTime, relativeTime, MODULE_KEYS, MODULE_LABELS, LOG_TYPE_LABELS } from "@/lib/format";
import {
  deleteHierarchyAction,
  deletePermissionAction,
  ensureLogChannelsAction,
  generateTicketPermissionsAction,
  saveCategoryDestinationAction,
  saveChannelPurposeAction,
  saveCounterAction,
  saveHierarchyAction,
  saveLogCategoryAction,
  savePermissionAction,
  saveWelcomeCardAction,
  syncAssetsAction,
  updateCounterNowAction,
} from "./actions";

export const dynamic = "force-dynamic";

const TABS: { key: string; label: string }[] = [
  { key: "generale", label: "Generale" },
  { key: "contatore", label: "Contatore membri" },
  { key: "benvenuto", label: "Benvenuto" },
  { key: "gerarchia", label: "Gerarchia ruoli" },
  { key: "ruoli", label: "Ruoli Discord" },
  { key: "canali", label: "Canali Discord" },
  { key: "categorie", label: "Categorie ticket" },
  { key: "permessi", label: "Permessi ticket" },
  { key: "automazioni", label: "Automazioni" },
  { key: "log", label: "Log Discord" },
  { key: "stato", label: "Stato bot" },
];

const ABILITIES: [string, string][] = [
  ["canView", "Visualizzare categoria"],
  ["canOpen", "Aprire ticket"],
  ["canViewOthers", "Vedere ticket altrui"],
  ["canReply", "Rispondere"],
  ["canClaim", "Prendere in carico"],
  ["canClose", "Chiudere"],
  ["canReopen", "Riaprire"],
  ["canTranscribe", "Gestire trascrizioni"],
  ["canAddParticipants", "Aggiungere partecipanti"],
  ["canChangePriority", "Modificare priorità"],
  ["canArchive", "Archiviare / trasferire"],
];

const SECTIONS = [
  "DIREZIONE",
  "MANAGEMENT E SVILUPPO",
  "STAFF AMMINISTRATIVO",
  "TEAM SPECIALIZZATI",
  "RESPONSABILI SETTORI",
  "RUOLO GENERALE",
];

type CategoryWithPermissions = TicketCategory & { permissions: TicketPermission[] };

type Data = {
  guild: DiscordGuild | null;
  counter: MemberCounterConfig | null;
  card: WelcomeCardConfig | null;
  welcome: WelcomeConfig | null;
  categories: CategoryWithPermissions[];
  hierarchy: HierarchyEntry[];
  roles: DiscordRoleSnapshot[];
  channels: DiscordChannelSnapshot[];
  logs: LogEntry[];
  logChannels: LogChannelConfig[];
  commands: BotCommand[];
  modules: { key: string; enabled: boolean; updatedAt: Date }[];
  counts: { ticketsOpen: number; accessActive: number; streamers: number };
};

function RoleSelect({
  roles,
  name,
  value,
  required,
}: {
  roles: DiscordRoleSnapshot[];
  name: string;
  value?: string | null;
  required?: boolean;
}) {
  return (
    <select name={name} defaultValue={value ?? ""} required={required}>
      <option value="">— non associato —</option>
      {roles
        .slice()
        .sort((a, b) => b.position - a.position)
        .map((role) => (
          <option key={role.roleId} value={role.roleId}>
            {role.name} · {role.roleId}
          </option>
        ))}
    </select>
  );
}

function ChannelSelect({
  channels,
  name,
  value,
  required,
}: {
  channels: DiscordChannelSnapshot[];
  name: string;
  value?: string | null;
  required?: boolean;
}) {
  return (
    <select name={name} defaultValue={value ?? ""} required={required}>
      <option value="">— non impostato —</option>
      {channels
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((channel) => (
          <option key={channel.channelId} value={channel.channelId}>
            #{channel.name} · {channel.channelId}
          </option>
        ))}
    </select>
  );
}

function roleLabel(roles: DiscordRoleSnapshot[], id?: string | null): string {
  if (!id) return "non associato";
  return roles.find((role) => role.roleId === id)?.name ?? id;
}

function channelLabel(channels: DiscordChannelSnapshot[], id?: string | null): string {
  if (!id) return "non impostato";
  return `#${channels.find((channel) => channel.channelId === id)?.name ?? id}`;
}

export default async function ConfigurationPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = await requireUser("discord.configuration");
  const params = await searchParams;
  const tab = TABS.some((entry) => entry.key === params.tab) ? params.tab! : "generale";

  const [guild, counter, card, welcome, categories, hierarchy, roles, channels, logs, logChannels, commands, modules, ticketsOpen, accessActive, streamers] =
    await Promise.all([
      db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }),
      db.memberCounterConfig.findUnique({ where: { id: "main" } }),
      db.welcomeCardConfig.findUnique({ where: { id: "main" } }),
      db.welcomeConfig.findUnique({ where: { id: "main" } }),
      db.ticketCategory.findMany({ include: { permissions: true }, orderBy: [{ position: "asc" }, { label: "asc" }] }),
      db.hierarchyEntry.findMany({ orderBy: [{ level: "desc" }, { position: "asc" }] }),
      db.discordRoleSnapshot.findMany({ orderBy: { position: "desc" } }),
      db.discordChannelSnapshot.findMany({ orderBy: { name: "asc" } }),
      db.logEntry.findMany({
        where: { module: { in: ["configuration", "hierarchy", "permissions", "counter", "welcome"] } },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      db.logChannelConfig.findMany({ orderBy: { type: "asc" } }),
      db.botCommand.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
      db.moduleConfig.findMany(),
      db.ticket.count({ where: { status: { not: "CLOSED" } } }),
      db.accessRequest.count({ where: { status: "APPROVED" } }),
      db.streamer.count({ where: { enabled: true } }),
    ]);

  const data: Data = {
    guild,
    counter,
    card,
    welcome,
    categories,
    hierarchy,
    roles,
    channels,
    logs,
    logChannels,
    commands,
    modules,
    counts: { ticketsOpen, accessActive, streamers },
  };

  const botOnline = Boolean(guild?.botOnline && guild.lastHeartbeat && Date.now() - guild.lastHeartbeat.getTime() < 60_000);
  const heartbeat = guild?.lastHeartbeat ?? null;
  const lastSnapshot = roles.length > 0 ? roles[0].updatedAt : null;
  const mappedEntries = hierarchy.filter((entry) => entry.discordRoleId).length;
  const permissionsTotal = categories.reduce((total, category) => total + category.permissions.length, 0);
  const activeModules = MODULE_KEYS.filter((key) => modules.find((module) => module.key === key)?.enabled ?? true).length;
  const lastPermissionGeneration = logs.find((log) => log.action === "Permessi generati dai ruoli suggeriti");

  return (
    <>
      <PageHeader
        title="Configurazione Discord"
        description="Contatore membri, benvenuto grafico, gerarchia ruoli, associazione ruoli e canali, categorie e permessi ticket."
        actions={
          <form action={syncAssetsAction}>
            <button type="submit" className="btn">
              Sincronizza ruoli e canali
            </button>
          </form>
        }
      />

      {roles.length === 0 ? (
        <Notice tone="warn">
          Nessuno snapshot di ruoli/canali disponibile: avvia il bot (o premi <strong>Sincronizza ruoli e canali</strong>) per
          poter associare gli ID reali del server.
        </Notice>
      ) : null}

      <div className="tabs">
        {TABS.map((entry) => (
          <Link
            key={entry.key}
            href={`/admin/discord/configuration?tab=${entry.key}`}
            className={entry.key === tab ? "active" : undefined}
          >
            {entry.label}
          </Link>
        ))}
      </div>

      {tab === "generale" ? (
        <>
          <div className="grid cols-4" style={{ marginBottom: 16 }}>
            <Stat label="Bot" value={botOnline ? "Online" : "Offline"} note={heartbeat ? `heartbeat ${relativeTime(heartbeat)}` : "nessun heartbeat"} />
            <Stat label="Membri" value={guild?.memberCount ?? 0} note="conteggio Discord, bot inclusi" />
            <Stat label="Ruoli mappati" value={`${mappedEntries}/${hierarchy.length}`} note="incarichi con Role ID" />
            <Stat label="Permessi categoria" value={permissionsTotal} note={`${categories.length} categorie`} />
          </div>

          <Card title="Server collegato">
            <div className="kv">
              <div>Nome server</div>
              <div>{guild?.name ?? "non ancora sincronizzato"}</div>
              <div>Guild ID</div>
              <div className="mono-cell">{process.env.DISCORD_GUILD_ID ?? "DISCORD_GUILD_ID non configurato"}</div>
              <div>Brand</div>
              <div>{process.env.DISCORD_BRAND_NAME ?? "Riverside RP"}</div>
              <div>URL portale</div>
              <div className="mono-cell">{process.env.APP_URL ?? "http://localhost:3000"}</div>
              <div>Snapshot ruoli/canali</div>
              <div>
                {roles.length} ruoli · {channels.length} canali {lastSnapshot ? `· aggiornato ${formatDateTime(lastSnapshot)}` : ""}
              </div>
              <div>Ticket attivi</div>
              <div>{data.counts.ticketsOpen}</div>
              <div>Accessi assistenza attivi</div>
              <div>{data.counts.accessActive}</div>
              <div>Streamer registrati</div>
              <div>{data.counts.streamers}</div>
            </div>
          </Card>

          <div className="grid cols-2">
            <Card title="Contatore membri" description={`Canale ${channelLabel(channels, counter?.channelId)}`}>
              <div className="kv">
                <div>Stato</div>
                <div>
                  <Badge tone={counter?.enabled ? "ok" : "neutral"}>{counter?.enabled ? "Attivo" : "Disattivo"}</Badge>
                </div>
                <div>Formato</div>
                <div className="mono-cell">{counter?.format ?? "—"}</div>
                <div>Intervallo</div>
                <div>{counter?.intervalSeconds ?? 600} secondi</div>
                <div>Ultimo aggiornamento</div>
                <div>{counter?.lastUpdatedAt ? formatDateTime(counter.lastUpdatedAt) : "mai"}</div>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <Link href="/admin/discord/configuration?tab=contatore" className="btn sm">
                  Configura
                </Link>
                <form action={updateCounterNowAction}>
                  <button type="submit" className="btn sm">
                    Aggiorna ora
                  </button>
                </form>
              </div>
            </Card>

            <Card title="Benvenuto grafico" description={`Canale ${channelLabel(channels, welcome?.channelId)}`}>
              <div className="kv">
                <div>Card</div>
                <div>
                  <Badge tone={card?.enabled ? "ok" : "neutral"}>{card?.enabled ? "Attiva" : "Disattiva"}</Badge>
                </div>
                <div>Sfondo</div>
                <div className="mono-cell">{card?.backgroundUrl ?? "default"}</div>
                <div>Dimensioni</div>
                <div>
                  {card?.width ?? 1000}×{card?.height ?? 400}
                </div>
                <div>Messaggio uscita</div>
                <div>{welcome?.leaveMessage ?? "—"}</div>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <Link href="/admin/discord/configuration?tab=benvenuto" className="btn sm">
                  Configura e anteprima
                </Link>
              </div>
            </Card>
          </div>

          <Card title="Moduli operativi" description={`${activeModules} moduli attivi su ${MODULE_KEYS.length}`}>
            <div className="row">
              {MODULE_KEYS.map((key) => {
                const enabled = modules.find((module) => module.key === key)?.enabled ?? true;
                return (
                  <Badge key={key} tone={enabled ? "ok" : "neutral"}>
                    {MODULE_LABELS[key]?.label ?? key}
                  </Badge>
                );
              })}
              <span className="spacer" />
              <Link href="/admin/discord/modules" className="btn sm">
                Gestisci moduli
              </Link>
            </div>
          </Card>
        </>
      ) : null}

      {tab === "contatore" ? (
        <>
          <Notice>
            Il numero mostrato è quello restituito da Discord (<span className="mono">guild.memberCount</span>): comprende gli
            eventuali bot presenti. Il canale viene rinominato solo se il valore cambia; l&apos;intervallo minimo è 300 secondi per
            rispettare i rate limit di Discord.
          </Notice>

          <Card title="Impostazioni contatore">
            <form action={saveCounterAction} className="form-grid">
              <Field label="Canale contatore">
                <ChannelSelect channels={channels} name="channelId" value={counter?.channelId} />
              </Field>
              <Field label="Formato nome" hint="Usa {count}. Esempio: ᴍᴇᴍʙʀɪ - {count}">
                <input type="text" name="format" defaultValue={counter?.format ?? "ᴍᴇᴍʙʀɪ - {count}"} />
              </Field>
              <Field label="Frequenza di aggiornamento (secondi)" hint="Minimo 300. Default 600.">
                <input type="number" name="intervalSeconds" min={300} defaultValue={counter?.intervalSeconds ?? 600} />
              </Field>
              <div className="field">
                <label>Stato</label>
                <label className="checkbox">
                  <input type="checkbox" name="enabled" defaultChecked={counter?.enabled ?? true} /> Contatore attivo
                </label>
              </div>
              <div className="form-actions span-2">
                <button type="submit" className="btn primary">
                  Salva impostazioni
                </button>
              </div>
            </form>
          </Card>

          <Card title="Ultimo aggiornamento">
            <div className="kv">
              <div>Valore attuale</div>
              <div>{counter?.lastValue?.toLocaleString("it-IT") ?? "—"}</div>
              <div>Nome canale applicato</div>
              <div className="mono-cell">{counter?.lastName ?? "—"}</div>
              <div>Data ultimo successo</div>
              <div>{counter?.lastUpdatedAt ? formatDateTime(counter.lastUpdatedAt) : "mai"}</div>
              <div>Ultimo errore</div>
              <div style={{ color: counter?.lastError ? "#dd9189" : undefined }}>{counter?.lastError ?? "nessuno"}</div>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <form action={updateCounterNowAction}>
                <button type="submit" className="btn">
                  Aggiorna ora
                </button>
              </form>
              <span className="muted small">L&apos;esito è visibile nella coda comandi e nei log (modulo counter).</span>
            </div>
          </Card>
        </>
      ) : null}

      {tab === "benvenuto" ? (
        <>
          <Card title="Anteprima grafica" description="Generata dal server con la configurazione attuale. Dati utilizzati: il tuo nome, il conteggio membri reale.">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/discord/welcome-card?v=${card?.updatedAt?.getTime() ?? 0}`}
              alt="Anteprima card di benvenuto"
              style={{ width: "100%", maxWidth: `${card?.width ?? 1000}px`, border: "1px solid var(--border)", borderRadius: 6 }}
            />
            <p className="muted small" style={{ marginTop: 8 }}>
              Nel server reale vengono usati l&apos;avatar e il nome del membro che entra, l&apos;icona del server e il numero membro.
            </p>
          </Card>

          <Card title="Card e messaggio di benvenuto">
            <form action={saveWelcomeCardAction} className="form-grid" encType="multipart/form-data">
              <Field label="Immagine di sfondo (URL o percorso)" hint="Es. /welcome/background.png oppure https://…">
                <input type="text" name="backgroundUrl" defaultValue={card?.backgroundUrl ?? "/welcome/background.png"} />
              </Field>
              <Field label="Carica nuova immagine" hint="PNG/JPG/WEBP, max 5 MB. Sostituisce il percorso sopra.">
                <input type="file" name="backgroundFile" accept="image/png,image/jpeg,image/webp" />
              </Field>
              <Field label="Logo server (URL o percorso)">
                <input type="text" name="logoUrl" defaultValue={card?.logoUrl ?? ""} />
              </Field>
              <Field label="Colore accento" hint="Formato #rrggbb">
                <input type="text" name="accentColor" defaultValue={card?.accentColor ?? "#4d7cf0"} />
              </Field>
              <Field label="Colore testo">
                <input type="text" name="textColor" defaultValue={card?.textColor ?? "#e8eaed"} />
              </Field>
              <Field label="Oscuramento sfondo (0-90)">
                <input type="number" name="overlayOpacity" min={0} max={90} defaultValue={card?.overlayOpacity ?? 55} />
              </Field>
              <Field label="Larghezza (px)">
                <input type="number" name="width" min={600} max={1600} defaultValue={card?.width ?? 1000} />
              </Field>
              <Field label="Altezza (px)">
                <input type="number" name="height" min={300} max={800} defaultValue={card?.height ?? 400} />
              </Field>
              <Field label="Testo alto (server)">
                <input type="text" name="title" defaultValue={card?.title ?? "RIVERSIDE RP"} />
              </Field>
              <Field label="Titolo benvenuto">
                <input type="text" name="subtitle" defaultValue={card?.subtitle ?? "BENVENUTO IN RIVERSIDE RP"} />
              </Field>
              <Field label="Testo informativo" hint="Variabili: {user}, {name}." span>
                <textarea name="footer" rows={3} defaultValue={card?.footer ?? ""} />
              </Field>
              <Field label="Canale benvenuto">
                <ChannelSelect channels={channels} name="welcomeChannelId" value={welcome?.channelId} />
              </Field>
              <Field label="Canale uscite">
                <ChannelSelect channels={channels} name="leaveChannelId" value={welcome?.leaveChannelId} />
              </Field>
              <Field label="Messaggio di uscita">
                <input type="text" name="leaveMessage" defaultValue={welcome?.leaveMessage ?? "Ha lasciato il server."} />
              </Field>
              <Field label="Etichetta numero membro" hint="Variabile {count}.">
                <input type="text" name="memberCountLabel" defaultValue={card?.memberCountLabel ?? "MEMBRO N° {count}"} />
              </Field>

              <div className="span-2">
                <div className="muted small" style={{ marginBottom: 6 }}>
                  Posizione e dimensioni elementi (px dall&apos;angolo in alto a sinistra)
                </div>
                <div className="grid cols-4">
                  <Field label="Avatar X">
                    <input type="number" name="avatarX" defaultValue={card?.avatarX ?? 64} />
                  </Field>
                  <Field label="Avatar Y">
                    <input type="number" name="avatarY" defaultValue={card?.avatarY ?? 112} />
                  </Field>
                  <Field label="Avatar lato">
                    <input type="number" name="avatarSize" defaultValue={card?.avatarSize ?? 176} />
                  </Field>
                  <Field label="Testo X">
                    <input type="number" name="textX" defaultValue={card?.textX ?? 280} />
                  </Field>
                  <Field label="Testo alto Y">
                    <input type="number" name="titleY" defaultValue={card?.titleY ?? 112} />
                  </Field>
                  <Field label="Nome Y">
                    <input type="number" name="nameY" defaultValue={card?.nameY ?? 168} />
                  </Field>
                  <Field label="Sottotitolo Y">
                    <input type="number" name="subtitleY" defaultValue={card?.subtitleY ?? 232} />
                  </Field>
                  <Field label="Testo info Y">
                    <input type="number" name="footerY" defaultValue={card?.footerY ?? 286} />
                  </Field>
                  <Field label="Font titolo">
                    <input type="number" name="titleFontSize" defaultValue={card?.titleFontSize ?? 24} />
                  </Field>
                  <Field label="Font nome">
                    <input type="number" name="nameFontSize" defaultValue={card?.nameFontSize ?? 46} />
                  </Field>
                  <Field label="Font sottotitolo">
                    <input type="number" name="subtitleFontSize" defaultValue={card?.subtitleFontSize ?? 22} />
                  </Field>
                  <Field label="Font info">
                    <input type="number" name="footerFontSize" defaultValue={card?.footerFontSize ?? 18} />
                  </Field>
                </div>
              </div>

              <div className="field span-2">
                <label>Opzioni</label>
                <label className="checkbox">
                  <input type="checkbox" name="enabled" defaultChecked={card?.enabled ?? true} /> Card grafica attiva
                </label>
                <label className="checkbox">
                  <input type="checkbox" name="showMemberCount" defaultChecked={card?.showMemberCount ?? true} /> Mostra numero membro
                </label>
              </div>

              <div className="form-actions span-2">
                <button type="submit" className="btn primary">
                  Salva card e benvenuto
                </button>
                <Link href="/admin/discord/welcome" className="btn">
                  Testi, ruoli e pulsanti
                </Link>
              </div>
            </form>
          </Card>
        </>
      ) : null}

      {tab === "gerarchia" ? (
        <>
          <Notice>
            La gerarchia è registrata come incarichi (nomi), non come ID. Ogni voce va associata al ruolo Discord reale tramite il
            menu; più incarichi possono appartenere alla stessa persona e non vengono create assegnazioni automatiche.
          </Notice>

          <Card title="Incarichi" description={`${hierarchy.length} voci · ${mappedEntries} associate a un ruolo Discord`} tight>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Sezione</th>
                    <th>Incarico</th>
                    <th>Persona</th>
                    <th>Ruolo Discord</th>
                    <th>Livello</th>
                    <th>Priorità</th>
                    <th>Stato</th>
                  </tr>
                </thead>
                <tbody>
                  {hierarchy.map((entry) => (
                    <tr key={entry.id}>
                      <td className="small muted">{entry.section}</td>
                      <td>{entry.name}</td>
                      <td className="small">{entry.assigneeName ?? "—"}</td>
                      <td className="mono-cell">{entry.discordRoleId ? roleLabel(roles, entry.discordRoleId) : "—"}</td>
                      <td className="num">{entry.level}</td>
                      <td className="num">{entry.priority}</td>
                      <td>
                        <Badge tone={entry.discordRoleId ? "ok" : "warn"}>{entry.discordRoleId ? "Configurato" : "Da associare"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {hierarchy.map((entry) => (
            <details className="disclosure" key={entry.id}>
              <summary>
                Modifica · {entry.name}
                <span className="muted small" style={{ marginLeft: "auto", marginRight: 10 }}>
                  {entry.section}
                </span>
              </summary>
              <div className="disclosure-body">
                <form action={saveHierarchyAction} className="form-grid">
                  <input type="hidden" name="id" value={entry.id} />
                  <Field label="Incarico">
                    <input type="text" name="name" defaultValue={entry.name} required />
                  </Field>
                  <Field label="Sezione">
                    <select name="section" defaultValue={entry.section}>
                      {[entry.section, ...SECTIONS.filter((section) => section !== entry.section)].map((section) => (
                        <option key={section} value={section}>
                          {section}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Persona assegnataria">
                    <input type="text" name="assigneeName" defaultValue={entry.assigneeName ?? ""} />
                  </Field>
                  <Field label="Ruolo Discord">
                    <RoleSelect roles={roles} name="discordRoleId" value={entry.discordRoleId} />
                  </Field>
                  <Field label="Livello gerarchico">
                    <input type="number" name="level" defaultValue={entry.level} />
                  </Field>
                  <Field label="Priorità">
                    <input type="number" name="priority" defaultValue={entry.priority} />
                  </Field>
                  <Field label="Ruolo superiore (nome incarico)">
                    <input type="text" name="parentName" defaultValue={entry.parentName ?? ""} />
                  </Field>
                  <Field label="Note">
                    <input type="text" name="notes" defaultValue={entry.notes ?? ""} />
                  </Field>
                  <div className="form-actions span-2">
                    <button type="submit" className="btn primary">
                      Salva voce
                    </button>
                  </div>
                </form>
                <form action={deleteHierarchyAction} style={{ marginTop: 10 }}>
                  <input type="hidden" name="id" value={entry.id} />
                  <button type="submit" className="btn sm danger">
                    Rimuovi incarico
                  </button>
                </form>
              </div>
            </details>
          ))}

          <details className="disclosure">
            <summary>Nuovo incarico</summary>
            <div className="disclosure-body">
              <form action={saveHierarchyAction} className="form-grid">
                <Field label="Incarico">
                  <input type="text" name="name" required />
                </Field>
                <Field label="Sezione">
                  <select name="section" defaultValue="STAFF AMMINISTRATIVO">
                    {SECTIONS.map((section) => (
                      <option key={section} value={section}>
                        {section}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Persona assegnataria">
                  <input type="text" name="assigneeName" />
                </Field>
                <Field label="Ruolo Discord">
                  <RoleSelect roles={roles} name="discordRoleId" />
                </Field>
                <Field label="Livello gerarchico">
                  <input type="number" name="level" defaultValue={50} />
                </Field>
                <Field label="Priorità">
                  <input type="number" name="priority" defaultValue={0} />
                </Field>
                <div className="form-actions span-2">
                  <button type="submit" className="btn primary">
                    Aggiungi incarico
                  </button>
                </div>
              </form>
            </div>
          </details>
        </>
      ) : null}

      {tab === "ruoli" ? (
        <Card
          title="Ruoli del server"
          description={`${roles.length} ruoli sincronizzati dal bot`}
          actions={
            <form action={syncAssetsAction}>
              <button type="submit" className="btn sm">
                Sincronizza
              </button>
            </form>
          }
          tight
        >
          {roles.length === 0 ? (
            <Empty>Nessun ruolo sincronizzato. Avvia il bot e premi Sincronizza.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Ruolo</th>
                    <th>Role ID</th>
                    <th>Colore</th>
                    <th>Posizione</th>
                    <th>Membri</th>
                    <th>Utilizzi</th>
                  </tr>
                </thead>
                <tbody>
                  {roles.map((role) => {
                    const usedInHierarchy = hierarchy.filter((entry) => entry.discordRoleId === role.roleId).length;
                    const usedInPermissions = categories.reduce(
                      (total, category) => total + category.permissions.filter((permission) => permission.discordRoleId === role.roleId).length,
                      0,
                    );
                    return (
                      <tr key={role.roleId}>
                        <td>{role.name}</td>
                        <td className="mono-cell">{role.roleId}</td>
                        <td>
                          <span
                            className="swatch"
                            style={{ background: role.color ? `#${role.color.toString(16).padStart(6, "0")}` : "#26292e" }}
                          />
                          <span className="mono-cell muted">#{role.color.toString(16).padStart(6, "0")}</span>
                        </td>
                        <td className="num">{role.position}</td>
                        <td className="num">{role.memberCount}</td>
                        <td className="small muted">
                          {usedInHierarchy} gerarchia · {usedInPermissions} permessi
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === "canali" ? (
        <Card
          title="Canali del server"
          description={`${channels.length} canali sincronizzati. La funzione assegnata è una nota di configurazione per il team.`}
          actions={
            <form action={syncAssetsAction}>
              <button type="submit" className="btn sm">
                Sincronizza
              </button>
            </form>
          }
          tight
        >
          {channels.length === 0 ? (
            <Empty>Nessun canale sincronizzato. Avvia il bot e premi Sincronizza.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Canale</th>
                    <th>Channel ID</th>
                    <th>Tipologia</th>
                    <th>Categoria</th>
                    <th>Funzione</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {channels.map((channel) => {
                    const used =
                      channel.channelId === counter?.channelId
                        ? "Contatore membri"
                        : channel.channelId === welcome?.channelId
                          ? "Benvenuto"
                          : channel.channelId === welcome?.leaveChannelId
                            ? "Uscite"
                            : null;
                    return (
                      <tr key={channel.channelId}>
                        <td>#{channel.name}</td>
                        <td className="mono-cell">{channel.channelId}</td>
                        <td className="small">{channel.type}</td>
                        <td className="small muted">{channel.parentName ?? "—"}</td>
                        <td>
                          {used ? <Badge tone="accent">{used}</Badge> : <span className="muted">—</span>}
                          {channel.purpose ? <div className="small muted">{channel.purpose}</div> : null}
                        </td>
                        <td className="actions">
                          <form action={saveChannelPurposeAction} className="inline-form">
                            <input type="hidden" name="channelId" value={channel.channelId} />
                            <input type="text" name="purpose" defaultValue={channel.purpose ?? ""} placeholder="Funzione" style={{ width: 150 }} />
                            <button type="submit" className="btn sm">
                              Salva
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === "categorie" ? (
        <>
          <Notice>
            Gli ID categoria ufficiali sono già applicati. Ogni ticket viene creato nella categoria Discord corrispondente; puoi
            modificare la destinazione senza toccare il codice.
          </Notice>
          <Card title="Destinazioni dei ticket" tight>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Categoria</th>
                    <th>Chiave</th>
                    <th>Modulo</th>
                    <th>ID categoria Discord</th>
                    <th>Ruoli suggeriti</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {categories.map((category) => (
                    <tr key={category.id}>
                      <td>{category.label}</td>
                      <td className="mono-cell">{category.key}</td>
                      <td className="small muted">{MODULE_LABELS[category.moduleKey]?.label ?? category.moduleKey}</td>
                      <td>
                        <form action={saveCategoryDestinationAction} className="inline-form" id={`cat-${category.id}`}>
                          <input type="hidden" name="id" value={category.id} />
                          <input
                            type="text"
                            name="parentChannelId"
                            defaultValue={category.parentChannelId ?? ""}
                            placeholder="123456789012345678"
                            style={{ width: 190 }}
                          />
                        </form>
                      </td>
                      <td className="small muted">{category.suggestedRoleNames.join(", ") || "—"}</td>
                      <td className="actions">
                        <button type="submit" form={`cat-${category.id}`} className="btn sm">
                          Salva
                        </button>
                        <Link href="/admin/discord/tickets" className="btn sm ghost">
                          Dettagli
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}

      {tab === "permessi" ? (
        <>
          <Notice>
            I permessi sono indipendenti per categoria e verificati dal bot. Se una categoria ha almeno un ruolo configurato,
            solo quei ruoli possono agire; senza configurazione valgono i ruoli supporto/staff della categoria.
          </Notice>
          <Card
            title="Configurazione iniziale suggerita"
            description="Crea i permessi delle categorie partendo dai ruoli suggeriti, risolvendo i nomi sui ruoli reali sincronizzati dal bot."
          >
            <form action={generateTicketPermissionsAction} className="row">
              <button type="submit" className="btn primary">
                Genera permessi dai ruoli suggeriti
              </button>
              <span className="muted small">
                I ruoli già presenti non vengono duplicati; i nomi non risolti sono riportati nei log.
              </span>
            </form>
            {lastPermissionGeneration ? (
              <p className="muted small" style={{ marginTop: 10 }}>
                Ultimo esito: {lastPermissionGeneration.description} ({formatDateTime(lastPermissionGeneration.createdAt)})
              </p>
            ) : null}
          </Card>

          {categories.map((category) => (
            <Card
              key={category.id}
              title={category.label}
              description={`${category.permissions.length} ruoli configurati · suggeriti: ${
                category.suggestedRoleNames.join(", ") || "—"
              }`}
              tight
            >
              {category.permissions.length === 0 ? (
                <Empty>Nessun permesso esplicito: valgono i ruoli supporto/staff della categoria.</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Ruolo</th>
                        <th>Permessi attivi</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {category.permissions.map((permission) => (
                        <tr key={permission.id}>
                          <td>{roleLabel(roles, permission.discordRoleId)}</td>
                          <td className="small">
                            {ABILITIES.filter(([field]) => Boolean(permission[field as keyof TicketPermission]))
                              .map(([, label]) => label)
                              .join(" · ") || "nessuno"}
                          </td>
                          <td className="actions">
                            <details>
                              <summary className="btn sm" style={{ display: "inline-flex" }}>
                                Modifica
                              </summary>
                              <div style={{ textAlign: "left", minWidth: 360, paddingTop: 8 }}>
                                <form action={savePermissionAction} className="grid" style={{ gap: 8 }}>
                                  <input type="hidden" name="categoryId" value={category.id} />
                                  <input type="hidden" name="discordRoleId" value={permission.discordRoleId} />
                                  <div className="grid cols-2" style={{ gap: 4 }}>
                                    {ABILITIES.map(([field, label]) => (
                                      <label className="checkbox" key={field}>
                                        <input
                                          type="checkbox"
                                          name={field}
                                          defaultChecked={Boolean(permission[field as keyof TicketPermission])}
                                        />{" "}
                                        {label}
                                      </label>
                                    ))}
                                  </div>
                                  <button type="submit" className="btn sm primary">
                                    Salva permessi
                                  </button>
                                </form>
                                <form action={deletePermissionAction} style={{ marginTop: 8 }}>
                                  <input type="hidden" name="id" value={permission.id} />
                                  <button type="submit" className="btn sm danger">
                                    Rimuovi ruolo
                                  </button>
                                </form>
                              </div>
                            </details>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <details className="disclosure" style={{ margin: 0, border: "none", borderTop: "1px solid var(--border)", borderRadius: 0 }}>
                <summary>Aggiungi ruolo autorizzato</summary>
                <div className="disclosure-body">
                  <form action={savePermissionAction} className="form-grid">
                    <input type="hidden" name="categoryId" value={category.id} />
                    <Field label="Ruolo Discord" span>
                      <RoleSelect roles={roles} name="discordRoleId" required />
                    </Field>
                    <Field label="Etichetta (facoltativa)" span>
                      <input type="text" name="label" placeholder="Responsabile Donazioni" />
                    </Field>
                    <div className="grid cols-2 span-2" style={{ gap: 4 }}>
                      {ABILITIES.map(([field, label]) => (
                        <label className="checkbox" key={field}>
                          <input
                            type="checkbox"
                            name={field}
                            defaultChecked={["canView", "canOpen", "canViewOthers", "canReply"].includes(field)}
                          />{" "}
                          {label}
                        </label>
                      ))}
                    </div>
                    <div className="form-actions span-2">
                      <button type="submit" className="btn primary">
                        Aggiungi permessi
                      </button>
                    </div>
                  </form>
                </div>
              </details>
            </Card>
          ))}
        </>
      ) : null}

      {tab === "automazioni" ? (
        <>
          <Card title="Nickname automatici" description="Regole collegate ai ruoli, con priorità ed eccezioni.">
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Priorità</th>
                    <th>Regola</th>
                    <th>Ruolo</th>
                    <th>Prefisso</th>
                    <th>Stato</th>
                  </tr>
                </thead>
                <tbody>
                  {(await db.nicknameRule.findMany({ orderBy: { priority: "desc" } })).map((rule) => (
                    <tr key={rule.id}>
                      <td className="num">{rule.priority}</td>
                      <td>{rule.label}</td>
                      <td className="mono-cell">{roleLabel(roles, rule.roleId)}</td>
                      <td className="mono-cell">{rule.prefix}</td>
                      <td>
                        <Badge tone={rule.enabled ? "ok" : "neutral"}>{rule.enabled ? "Attiva" : "Disattiva"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <Link href="/admin/discord/roles" className="btn sm">
                Gestisci automazioni nickname
              </Link>
            </div>
          </Card>

          <Card title="Moduli" description="Attivazione e disattivazione delle funzionalità del bot." tight>
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Modulo</th>
                    <th>Chiave</th>
                    <th>Stato</th>
                    <th>Aggiornato</th>
                  </tr>
                </thead>
                <tbody>
                  {MODULE_KEYS.map((key) => {
                    const module = modules.find((entry) => entry.key === key);
                    return (
                      <tr key={key}>
                        <td>{MODULE_LABELS[key]?.label ?? key}</td>
                        <td className="mono-cell">{key}</td>
                        <td>
                          <Badge tone={module?.enabled ?? true ? "ok" : "neutral"}>{module?.enabled ?? true ? "Attivo" : "Disattivo"}</Badge>
                        </td>
                        <td className="num">{module ? formatDateTime(module.updatedAt) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <Link href="/admin/discord/modules" className="btn sm">
                Gestisci moduli
              </Link>
            </div>
          </Card>
        </>
      ) : null}

      {tab === "log" ? (
        <>
          <Card
            title="Canali di log Discord"
            description="Un canale per tipo di log, creato dal bot nella categoria configurata."
          >
            <form action={saveLogCategoryAction} className="row">
              <div className="field" style={{ maxWidth: 320 }}>
                <label htmlFor="logCategoryId">Categoria log (ID)</label>
                <input
                  id="logCategoryId"
                  name="logCategoryId"
                  defaultValue={guild?.logCategoryId ?? ""}
                  placeholder="1579487317335478409"
                />
              </div>
              <button type="submit" className="btn primary">
                Salva categoria
              </button>
              <span className="spacer" />
              <button type="submit" formAction={ensureLogChannelsAction} className="btn">
                Crea / verifica canali
              </button>
            </form>

            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Canale</th>
                    <th>ID</th>
                  </tr>
                </thead>
                <tbody>
                  {(["TICKET", "STAFF", "USER", "SYSTEM", "MODERATION"] as const).map((type) => {
                    const entry = logChannels.find((row) => row.type === type);
                    return (
                      <tr key={type}>
                        <td>{LOG_TYPE_LABELS[type] ?? type}</td>
                        <td className="mono-cell">
                          {entry ? channelLabel(channels, entry.channelId) : "non creato"}
                        </td>
                        <td className="mono-cell small">{entry?.channelId ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {guild?.logChannelId ? (
              <p className="muted small" style={{ marginTop: 10 }}>
                Canale generale: <span className="mono-cell">{channelLabel(channels, guild.logChannelId)}</span>
              </p>
            ) : null}
          </Card>

          <Card
            title="Modifiche di configurazione"
            description="Amministratore, operazione, valore precedente e nuovo valore."
            tight
          >
          {logs.length === 0 ? (
            <Empty>Nessuna modifica registrata.</Empty>
          ) : (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Modulo</th>
                    <th>Operazione</th>
                    <th>Dettaglio</th>
                    <th>Amministratore</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="num">{formatDateTime(log.createdAt)}</td>
                      <td className="small">{log.module}</td>
                      <td>{log.action}</td>
                      <td className="small">
                        {log.description}
                        {log.meta ? <div className="muted mono-cell">{JSON.stringify(log.meta).slice(0, 220)}</div> : null}
                      </td>
                      <td className="small muted">{log.actorTag ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </Card>
        </>
      ) : null}

      {tab === "stato" ? (
        <>
          <div className="grid cols-4" style={{ marginBottom: 16 }}>
            <Stat label="Bot" value={botOnline ? "Online" : "Offline"} note={guild?.botVersion ?? "versione n/d"} />
            <Stat label="Heartbeat" value={heartbeat ? relativeTime(heartbeat) : "mai"} note={`latenza ${guild?.latencyMs ?? 0} ms`} />
            <Stat label="Membri" value={guild?.memberCount ?? 0} />
            <Stat label="Avviato" value={guild?.startedAt ? formatDateTime(guild.startedAt) : "—"} />
          </div>

          <Card title="Ultimi comandi dal pannello" tight>
            {commands.length === 0 ? (
              <Empty>Nessun comando registrato.</Empty>
            ) : (
              <div className="table-wrap">
                <table className="data">
                  <thead>
                    <tr>
                      <th>Comando</th>
                      <th>Stato</th>
                      <th>Richiesto</th>
                      <th>Esito</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commands.map((command) => (
                      <tr key={command.id}>
                        <td className="mono-cell">{command.type}</td>
                        <td>
                          <Badge tone={command.status === "DONE" ? "ok" : command.status === "FAILED" ? "danger" : "warn"}>
                            {command.status}
                          </Badge>
                        </td>
                        <td className="num">{formatDateTime(command.createdAt)}</td>
                        <td className="small muted">{command.error ?? command.result ?? "in attesa"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted small" style={{ marginTop: 10 }}>
              Utente: {user.displayName} ({user.role}). Le operazioni che richiedono Discord vengono eseguite dal bot.
            </p>
          </Card>
        </>
      ) : null}
    </>
  );
}
