import { randomBytes } from "node:crypto";
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, MessageFlags, ModalBuilder,
  StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
  type ButtonInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction,
} from "discord.js";
import { db } from "../../lib/db";
import { HUB_COLOR, readHubTemplate, type HubTemplate } from "../../lib/hub-template";
import { TICKET_STATUS_LABELS } from "../../lib/format";
import { canCloseHubTicket, hubTicketCategoryIds, resolveHubActor, type HubActor } from "../hub-access";
import {
  claimHubTicket, HUB_PAGE_SIZE, hubPlayerSummary, listHubNotifications, listHubTickets, personalTickets,
  rateHubTicket, readHubNotifications, searchHubPlayers,
} from "../hub-records";
import { callUserToAssistance, getAssistanceConfig } from "./assistance";
import { getAccessConfig, isModuleEnabled, listTicketCategories } from "./config";
import { hubHome } from "./hub-panel";
import { closeTicket } from "./tickets";
import { buttonRow, errorText, panel, selectRow, subtext, text, v2Message } from "./ui";

type Interaction = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;
type Session = { id: string; userId: string; guildId: string; channelId: string; expires: number };
type Context = { interaction: Interaction; session: Session; actor: HubActor; template: HubTemplate };
const sessions = new Map<string, Session>();
const SESSION_MS = 12 * 60_000;
const MAX_SESSIONS = 1500;
const AMBER = 0xf59e0b;
const GREEN = 0x22c55e;
const ROSE = 0xec4899;
const CYAN = 0x22d3ee;
const mentions = { parse: [] as [] };

function createSession(userId: string, guildId: string, channelId: string): Session {
  const now = Date.now();
  for (const [id, session] of sessions) if (session.expires <= now) sessions.delete(id);
  while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value!);
  const session = { id: randomBytes(12).toString("base64url"), userId, guildId, channelId, expires: now + SESSION_MS };
  sessions.set(session.id, session);
  return session;
}

function privateSession(interaction: Interaction, id: string): Session | null {
  const session = sessions.get(id);
  return session && session.userId === interaction.user.id && session.guildId === interaction.guildId
    && session.channelId === interaction.channelId && session.expires > Date.now() ? session : null;
}

function control(session: Session, route: string, label: string, style = ButtonStyle.Secondary) {
  return new ButtonBuilder().setCustomId(`rhub:${session.id}:${route}`).setLabel(label).setStyle(style);
}

function feature(id: string, label: string) {
  return new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(ButtonStyle.Secondary);
}

function screen(title: string, body: string, context = "RIVERSIDE HUB", color = HUB_COLOR, avatar?: string) {
  const container = panel({ title: errorText(title), description: errorText(body), accentColor: color, thumbnailUrl: avatar });
  container.addTextDisplayComponents(subtext(context));
  return container;
}

function nav(container: ReturnType<typeof screen>, session: Session, route?: string, back?: string) {
  container.addActionRowComponents(buttonRow(
    control(session, "home", "Home"),
    ...(back && back !== "home" ? [control(session, back, "Indietro")] : []),
    ...(route ? [control(session, route, "Aggiorna")] : []),
  ));
  return container;
}

function denied(session: Session, title = "AUTORIZZAZIONE INSUFFICIENTE", body = "Il tuo account non è autorizzato a utilizzare questa funzionalità.") {
  return nav(screen(title, body, "RIVERSIDE HUB · ACCESSO", AMBER), session, undefined, "player");
}

function notFound(session: Session) {
  return denied(session, "PRATICA NON ACCESSIBILE", "Non disponi delle autorizzazioni necessarie per consultare questa pratica.");
}

function paginate(container: ReturnType<typeof screen>, s: Session, route: string, offset: number, hasMore: boolean) {
  const buttons = [];
  if (offset > 0) buttons.push(control(s, `${route}:${offset - 1}`, "Precedente"));
  if (hasMore && offset < 100) buttons.push(control(s, `${route}:${offset + 1}`, "Successiva"));
  if (buttons.length) container.addActionRowComponents(buttonRow(...buttons));
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" }).format(date);
}

const noRecords = "NESSUNA PRATICA PRESENTE\nAl momento non risultano pratiche disponibili.";
const branches = new Set(["player", "support", "justice", "organization", "creator", "staff", "profile"]);

async function showTicketMenu(context: Context, mode: string) {
  const { session, actor, template } = context;
  const body = "Scegli una categoria per avviare il modulo esistente.";
  const container = screen("APRI UN TICKET", body, "RIVERSIDE HUB / SUPPORT CENTER", CYAN);
  const enabled = await isModuleEnabled("tickets");
  const categories = enabled ? await listTicketCategories() : [];
  const options = [];
  for (const category of categories) {
    if (!await isModuleEnabled(category.moduleKey || "tickets")) continue;
    if (mode === "creator" && category.key !== "streamer") continue;
    if (mode === "validation" && category.key !== "convalida") continue;
    if (category.key === "streamer" && !actor.roleIds.includes(template.streamerRoleId)) continue;
    const allowed = category.key === "streamer" || category.openToEveryone || await db.ticketPermission.findFirst({
      where: { categoryId: category.id, discordRoleId: { in: actor.roleIds }, canOpen: true }, select: { id: true },
    });
    if (!allowed) {
      // Stessa regola del handler ticket: senza matrice esplicita, l'apertura è consentita.
      if (await db.ticketPermission.count({ where: { categoryId: category.id } }) > 0) continue;
    }
    options.push({ label: category.label.slice(0, 100), value: category.key, description: category.description.slice(0, 100) || undefined, emoji: category.emoji || undefined });
    if (options.length === 25) break;
  }
  if (options.length) container.addActionRowComponents(selectRow(new StringSelectMenuBuilder()
    .setCustomId("ticket:open").setPlaceholder("Seleziona la categoria").addOptions(options)));
  else container.addTextDisplayComponents(text(errorText("Nessuna categoria disponibile per il tuo account.")));
  return nav(container, session, undefined, "support");
}

async function showTickets(ctx: Context, kind: string, offset: number) {
  const { session, actor } = ctx;
  const staff = kind === "stafftickets" || kind === "assigned";
  if (staff && !actor.permissions.has("hub.tickets.view")) return denied(session);
  const categoryIds = staff ? await hubTicketCategoryIds(actor, "view") : [];
  const closed = kind === "feedback";
  const rows = await listHubTickets(staff
    ? { categoryId: { in: categoryIds }, ...(kind === "assigned" ? { assignedToId: actor.discordId } : { status: { notIn: ["CLOSED", "RESOLVED"] } }) }
    : { ...personalTickets(actor.discordId, kind === "validations"), ...(closed ? { status: "CLOSED" as const, hubFeedback: { is: null } } : {}) },
  offset);
  const title = kind === "validations" ? "LE MIE CONVALIDE" : closed ? "RECENSISCI ASSISTENZA" : staff ? "GESTIONE TICKET" : "I MIEI TICKET";
  const container = screen(title, rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((ticket) =>
    `#${ticket.number} · ${ticket.category.label} · ${TICKET_STATUS_LABELS[ticket.status]}`).join("\n") : noRecords,
  `RIVERSIDE HUB / ${staff ? "STAFF CONTROL" : "PLAYER CENTER"} / Pagina ${offset + 1}`, staff ? ROSE : CYAN);
  if (rows.length) container.addActionRowComponents(selectRow(new StringSelectMenuBuilder()
    .setCustomId(`rhub:${session.id}:${staff ? "staffpick" : "ticketpick"}`).setPlaceholder("Seleziona una pratica")
    .addOptions(rows.slice(0, HUB_PAGE_SIZE).map((ticket) => ({
      value: ticket.id, label: `#${ticket.number} · ${ticket.category.label}`.slice(0, 100), description: TICKET_STATUS_LABELS[ticket.status],
    })))));
  paginate(container, session, kind, offset, rows.length > HUB_PAGE_SIZE);
  return nav(container, session, `${kind}:${offset}`, staff ? "staff" : "player");
}

async function showTicket(ctx: Context, id: string, staff: boolean) {
  const { actor, session } = ctx;
  const categoryIds = staff ? await hubTicketCategoryIds(actor, "view") : [];
  const [ticket] = await listHubTickets({ id, ...(staff ? { categoryId: { in: categoryIds } } : personalTickets(actor.discordId)) });
  if (!ticket) return notFound(session);
  const body = [
    `Categoria: ${ticket.category.label}`, `Stato: ${TICKET_STATUS_LABELS[ticket.status]}`, `Aperto il ${formatDate(ticket.createdAt)}`,
    ...(ticket.assignedToTag ? [`Operatore: ${ticket.assignedToTag}`] : []),
    ...(ticket.hubFeedback && !staff ? [`La tua valutazione: ${ticket.hubFeedback.rating}/5`] : []),
  ].join("\n");
  const container = screen(`TICKET #${ticket.number}`, body, "RIVERSIDE HUB / PRATICHE", CYAN);
  if (ticket.channelId && ticket.status !== "CLOSED") container.addActionRowComponents(buttonRow(
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Conversazione privata")
      .setURL(`https://discord.com/channels/${session.guildId}/${ticket.channelId}`),
  ));
  if (!staff && ticket.status === "CLOSED" && !ticket.hubFeedback) container.addActionRowComponents(buttonRow(
    ...[1, 2, 3, 4, 5].map((rating) => control(session, `rate:${id}:${rating}`, String(rating))),
  ));
  if (staff && !ticket.assignedToId && !ticket.assignedToTag && ticket.status !== "CLOSED" && ticket.status !== "RESOLVED") {
    const category = await db.ticket.findUnique({ where: { id }, select: { categoryId: true, ownerId: true } });
    if (category && category.ownerId !== actor.discordId && (await hubTicketCategoryIds(actor, "claim")).includes(category.categoryId)) {
      container.addActionRowComponents(buttonRow(control(session, `claim:${id}`, "Prendi in carico", ButtonStyle.Primary)));
    }
  }
  if (staff && await canCloseHubTicket(actor, ticket.id)) {
    container.addActionRowComponents(buttonRow(control(session, `close:${ticket.id}`, "Chiudi ticket", ButtonStyle.Danger)));
  }
  return nav(container, session, `${staff ? "staffticket" : "ticket"}:${id}`, staff ? "stafftickets" : "tickets");
}

async function showNotifications(ctx: Context, kind: string, offset: number) {
  const { actor, session } = ctx;
  const rows = await listHubNotifications(actor.discordId, offset, kind === "unread");
  const container = screen("CENTRO NOTIFICHE", rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((item) =>
    `${item.readAt ? "" : "Nuova · "}${item.title} · ${formatDate(item.createdAt)}`).join("\n") : noRecords,
  `RIVERSIDE HUB / MY RIVERSIDE / Pagina ${offset + 1}`, CYAN);
  if (rows.length) container.addActionRowComponents(selectRow(new StringSelectMenuBuilder()
    .setCustomId(`rhub:${session.id}:noticepick`).setPlaceholder("Apri una notifica")
    .addOptions(rows.slice(0, HUB_PAGE_SIZE).map((item) => ({ value: item.id, label: item.title.slice(0, 100) })))));
  container.addActionRowComponents(buttonRow(
    control(session, kind === "unread" ? "notifications" : "unread", kind === "unread" ? "Tutte" : "Solo non lette"),
    ...(rows.some((item) => !item.readAt) ? [control(session, "readall", "Segna tutte come lette")] : []),
  ));
  paginate(container, session, kind, offset, rows.length > HUB_PAGE_SIZE);
  return nav(container, session, `${kind}:${offset}`, "profile");
}

async function render(ctx: Context, route: string, arg?: string, value?: string): Promise<ReturnType<typeof screen>> {
  const { interaction, session, actor, template } = ctx;
  const { discordId, permissions } = actor;
  if (branches.has(route) && !template.areas.some((area) => area.key === route && area.visible)) return denied(session);
  const offset = arg && /^\d{1,3}$/.test(arg) ? Math.min(Number(arg), 100) : 0;
  const skip = offset * HUB_PAGE_SIZE;
  switch (route) {
    case "home": return hubHome(template, `rhub:${session.id}`, false);
    case "player":
    case "profile": {
      const { profile, tickets, requests, calls, unread } = await hubPlayerSummary(discordId);
      const name = interaction.member && "displayName" in interaction.member ? interaction.member.displayName : interaction.user.displayName;
      const body = [
        "Questa è la tua area personale Riverside.", "LA TUA SITUAZIONE",
        `Richieste di assistenza attive: ${requests}`, `Ticket aperti: ${tickets}`,
        `Convocazioni attive: ${calls}`, `Comunicazioni non lette: ${unread}`,
        ...(profile ? [`Verifica: ${profile.verificationStatus} · Whitelist: ${profile.whitelistStatus}`] : []),
      ].join("\n");
      const c = screen(`BENVENUTO, ${name}`, body, route === "player" ? "RIVERSIDE HUB / PLAYER CENTER" : "RIVERSIDE HUB / MY RIVERSIDE", CYAN,
        interaction.user.displayAvatarURL({ size: 128 }));
      c.addActionRowComponents(buttonRow(control(session, "tickets", "I miei ticket"), control(session, "validations", "Le mie convalide"),
        control(session, "assistance", "Le mie richieste"), control(session, "calls", "Convocazioni")));
      c.addActionRowComponents(buttonRow(control(session, "notifications", "Notifiche"), control(session, "justice", "Provvedimenti"),
        control(session, "feedback", "Recensisci assistenza"), control(session, "activities", "Bandi e appuntamenti")));
      if (profile?.verificationStatus !== "VERIFIED") {
        const verification = await db.verificationConfig.findUnique({ where: { id: "main" }, select: { enabled: true } });
        if (verification?.enabled) c.addActionRowComponents(buttonRow(feature("welcome:verify", "Verifica account")));
      } else if (profile.whitelistStatus !== "APPROVED") {
        c.addActionRowComponents(buttonRow(feature("wl:start", "Modulo whitelist")));
      }
      return nav(c, session, route);
    }
    case "support": {
      const cfg = await getAssistanceConfig();
      const access = await isModuleEnabled("access_control") && (await getAccessConfig()).enabled;
      const c = screen("SUPPORT CENTER", "Apri un ticket o invia una richiesta tramite il modulo di assistenza.", "RIVERSIDE HUB / SUPPORT CENTER", CYAN);
      c.addActionRowComponents(buttonRow(control(session, "open:all", "Apri un ticket", ButtonStyle.Primary),
        ...(cfg.enabled ? [feature("assistance:open", "Richiedi assistenza")] : []), control(session, "tickets", "I miei ticket"),
        control(session, "calls", "Convocazioni"), control(session, "feedback", "Recensisci assistenza")));
      if (access) c.addActionRowComponents(buttonRow(feature("access:start", "Richiedi accesso assistenza")));
      return nav(c, session);
    }
    case "creator": {
      const allowed = actor.roleIds.includes(template.streamerRoleId);
      const c = screen(allowed ? "CREATOR CENTER" : "ACCESSO RISERVATO", allowed
        ? "Apri una richiesta di Creator Support." : "Il Creator Support è dedicato agli streamer ufficiali di Riverside RP. Il tuo account non possiede il ruolo Streamer richiesto.",
      "RIVERSIDE HUB / CREATOR CENTER", allowed ? ROSE : AMBER);
      const bando = await db.bandoConfig.findUnique({ where: { key: "streamer" }, select: { enabled: true, label: true } });
      c.addActionRowComponents(buttonRow(allowed ? control(session, "open:creator", "Ticket Streamer", ButtonStyle.Primary)
        : control(session, "support", "Assistenza generale")));
      if (bando?.enabled) c.addActionRowComponents(selectRow(new StringSelectMenuBuilder().setCustomId("bando:open")
        .setPlaceholder("Programma creator").addOptions({ label: "Candidatura streamer", value: "streamer" })));
      return nav(c, session);
    }
    case "open": return showTicketMenu(ctx, arg ?? "all");
    case "tickets":
    case "validations":
    case "feedback":
    case "stafftickets":
    case "assigned": {
      const c = await showTickets(ctx, route, offset);
      if (route === "validations") c.addActionRowComponents(buttonRow(control(session, "open:validation", "Nuova convalida")));
      return c;
    }
    case "ticketpick":
    case "staffpick":
    case "ticket":
    case "staffticket": return showTicket(ctx, value ?? arg ?? "", route.startsWith("staff"));
    case "claim": {
      const result = await claimHubTicket(actor, arg ?? "", interaction.user.tag, "discord");
      if (result.status === "DENIED") return notFound(session);
      return nav(result.status === "OK" ? screen("OPERAZIONE COMPLETATA", `Identificativo operazione: #${result.operationId}`, "RIVERSIDE HUB / STAFF CONTROL", GREEN)
        : screen("OPERAZIONE GIÀ REGISTRATA", "Il ticket è già assegnato oppure non è più attivo.", "RIVERSIDE HUB / STAFF CONTROL", AMBER),
      session, undefined, "stafftickets");
    }
    case "readall": await readHubNotifications(discordId); return showNotifications(ctx, "notifications", 0);
    case "notifications":
    case "unread": return showNotifications(ctx, route, offset);
    case "noticepick":
    case "notice": {
      const item = await db.hubNotification.findFirst({ where: { id: value ?? arg ?? "", discordId } });
      if (!item) return notFound(session);
      await readHubNotifications(discordId, item.id);
      const c = screen(item.title, item.body, `RIVERSIDE HUB / NOTIFICHE / ${formatDate(item.createdAt)}`, CYAN);
      if (item.ticketId) c.addActionRowComponents(buttonRow(control(session, `ticket:${item.ticketId}`, "Visualizza pratica")));
      return nav(c, session, undefined, "notifications");
    }
    case "assistance":
    case "staffassistance": {
      const staff = route === "staffassistance";
      if (staff && !permissions.has("hub.assistance.view")) return denied(session);
      const rows = await db.assistanceRequest.findMany({
        where: staff ? { status: { not: "CLOSED" } } : { discordId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: HUB_PAGE_SIZE + 1,
        select: { number: true, status: true, createdAt: true },
      });
      const c = screen(staff ? "GESTIONE ASSISTENZA" : "LE MIE RICHIESTE", rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((row) =>
        `#${row.number} · ${row.status} · ${formatDate(row.createdAt)}`).join("\n") : noRecords);
      paginate(c, session, route, offset, rows.length > HUB_PAGE_SIZE);
      return nav(c, session, `${route}:${offset}`, staff ? "staff" : "support");
    }
    case "calls":
    case "staffcalls": {
      const staff = route === "staffcalls";
      if (staff && !permissions.has("hub.convocations.manage")) return denied(session);
      const rows = await db.assistanceAccess.findMany({
        where: staff ? { active: true } : { discordId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: HUB_PAGE_SIZE + 1,
        select: { id: true, discordTag: true, channelId: true, active: true, createdAt: true },
      });
      const c = screen("CONVOCAZIONI", rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((row) =>
        `${staff ? `${row.discordTag ?? "Giocatore"} · ` : ""}${formatDate(row.createdAt)} · ${row.active ? "Accesso attivo" : "Accesso revocato"}`).join("\n") : noRecords);
      if (staff) c.addActionRowComponents(buttonRow(control(session, "call", "Convoca giocatore", ButtonStyle.Primary)));
      else for (const channelId of [...new Set(rows.filter((row) => row.active).map((row) => row.channelId))].slice(0, 3)) {
        c.addActionRowComponents(buttonRow(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Apri canale vocale")
          .setURL(`https://discord.com/channels/${session.guildId}/${channelId}`)));
      }
      paginate(c, session, route, offset, rows.length > HUB_PAGE_SIZE);
      return nav(c, session, `${route}:${offset}`, staff ? "staff" : "player");
    }
    case "justice": {
      const rows = await db.moderationCase.findMany({
        where: { discordId, action: { in: ["WARN", "BAN", "TIMEOUT", "KICK", "UNBAN"] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: HUB_PAGE_SIZE + 1,
        select: { caseNumber: true, action: true, createdAt: true },
      });
      const c = screen("RIVERSIDE JUSTICE CENTER", rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((row) =>
        `Discord · #${row.caseNumber} · ${row.action} · ${formatDate(row.createdAt)}`).join("\n") : noRecords, "RIVERSIDE HUB / JUSTICE CENTER", AMBER);
      paginate(c, session, route, offset, rows.length > HUB_PAGE_SIZE);
      return nav(c, session, `${route}:${offset}`, "player");
    }
    case "organization": {
      const rows = await db.faction.findMany({
        where: { leader: { discordId } }, orderBy: [{ name: "asc" }, { id: "asc" }], skip, take: HUB_PAGE_SIZE + 1,
        select: { name: true, status: true, type: true },
      });
      if (!rows.length && offset === 0) return denied(session, "AREA RISERVATA ALLE ORGANIZZAZIONI", "Non risulti responsabile di un’organizzazione registrata.");
      const c = screen("ORGANIZATION CENTER", rows.slice(0, HUB_PAGE_SIZE).map((row) => `${row.name} · ${row.type} · ${row.status}`).join("\n"));
      paginate(c, session, route, offset, rows.length > HUB_PAGE_SIZE);
      return nav(c, session, `${route}:${offset}`);
    }
    case "activities": {
      const [applications, appointments, bandi] = await Promise.all([
        db.application.findMany({ where: { OR: [{ discordId }, { member: { discordId } }] }, orderBy: { createdAt: "desc" }, take: 4, select: { type: true, status: true } }),
        db.appointment.findMany({ where: { OR: [{ discordId }, { member: { discordId } }] }, orderBy: { createdAt: "desc" }, take: 4, select: { department: true, status: true } }),
        db.bandoConfig.findMany({ where: { enabled: true }, orderBy: [{ position: "asc" }, { id: "asc" }], take: 25, select: { key: true, label: true, emoji: true } }),
      ]);
      const lines = [...applications.map((row) => `Candidatura ${row.type} · ${row.status}`), ...appointments.map((row) => `Appuntamento ${row.department} · ${row.status}`)];
      const c = screen("BANDI E APPUNTAMENTI", lines.join("\n") || "Nessuna candidatura o appuntamento recente.");
      if (bandi.length) c.addActionRowComponents(selectRow(new StringSelectMenuBuilder().setCustomId("bando:open").setPlaceholder("Seleziona un bando")
        .addOptions(bandi.map((row) => ({ value: row.key, label: row.label.slice(0, 100), emoji: row.emoji || undefined })))));
      c.addActionRowComponents(selectRow(new StringSelectMenuBuilder().setCustomId("appointment:open").setPlaceholder("Richiedi un appuntamento")
        .addOptions({ value: "ems", label: "EMS", emoji: "🏥" }, { value: "lspd", label: "LSPD", emoji: "🚓" }, { value: "governo", label: "Governo", emoji: "🏛️" })));
      return nav(c, session, "activities", "player");
    }
    case "staff": {
      const modules = [
        ["hub.tickets.view", "stafftickets", "Gestione ticket"],
        ["hub.tickets.view", "assigned", "Le mie pratiche"],
        ["hub.assistance.view", "staffassistance", "Assistenza"],
        ["hub.convocations.manage", "staffcalls", "Convocazioni"],
        ["hub.players.search", "search", "Cerca giocatore"],
        ["hub.monitoring.view", "monitoring", "Attenzionati"],
        ["hub.feedback.view", "stafffeedback", "Recensioni"],
      ].filter(([permission]) => permissions.has(permission));
      if (!modules.length) {
        const c = screen("AREA RISERVATA ALLO STAFF", "Il tuo account non dispone delle autorizzazioni necessarie per accedere allo Staff Control.", "RIVERSIDE HUB / STAFF CONTROL", AMBER);
        c.addActionRowComponents(buttonRow(control(session, "player", "Player Center"), control(session, "support", "Support Center")));
        return nav(c, session);
      }
      const counts: string[] = [];
      if (permissions.has("hub.tickets.view")) {
        const ids = await hubTicketCategoryIds(actor, "view");
        counts.push(`Ticket in attesa: ${await db.ticket.count({ where: { categoryId: { in: ids }, status: "OPEN" } })}`);
        counts.push(`Convalide in attesa: ${await db.ticket.count({ where: { categoryId: { in: ids }, category: { key: "convalida" }, status: "OPEN" } })}`);
      }
      if (permissions.has("hub.assistance.view")) counts.push(`Richieste assistenza: ${await db.assistanceRequest.count({ where: { status: "PENDING" } })}`);
      if (permissions.has("hub.convocations.manage")) counts.push(`Convocazioni attive: ${await db.assistanceAccess.count({ where: { active: true } })}`);
      const c = screen("RIVERSIDE STAFF CONTROL", [`Bentornato, ${interaction.user.displayName}.`, ...counts].join("\n"), "RIVERSIDE HUB / STAFF CONTROL", ROSE);
      for (let i = 0; i < modules.length; i += 4) c.addActionRowComponents(buttonRow(...modules.slice(i, i + 4)
        .map(([, screenKey, label]) => control(session, screenKey, label))));
      return nav(c, session, "staff");
    }
    case "monitoring": {
      if (!permissions.has("hub.monitoring.view")) return denied(session);
      const rows = await db.citizenAttention.findMany({
        where: { resolvedAt: null, status: { not: "NONE" } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: HUB_PAGE_SIZE + 1,
        select: { category: true, status: true, createdAt: true, member: { select: { discordUsername: true } } },
      });
      const c = screen("RIVERSIDE STAFF MONITORING", rows.length ? rows.slice(0, HUB_PAGE_SIZE).map((row) =>
        `${row.member.discordUsername ?? "Profilo senza username"} · ${row.category} · ${row.status} · ${formatDate(row.createdAt)}`).join("\n") : noRecords);
      paginate(c, session, route, offset, rows.length > HUB_PAGE_SIZE);
      return nav(c, session, route, "staff");
    }
    case "stafffeedback": {
      if (!permissions.has("hub.feedback.view")) return denied(session);
      const categoryId = { in: await hubTicketCategoryIds(actor, "view") };
      const summary = await db.hubTicketFeedback.groupBy({ by: ["rating"], where: { categoryId }, _count: { _all: true } });
      const count = summary.reduce((sum, item) => sum + item._count._all, 0);
      const average = count ? (summary.reduce((sum, item) => sum + item.rating * item._count._all, 0) / count).toFixed(2) : "—";
      return nav(screen("FEEDBACK CENTER", `Valutazioni: ${count}\nMedia: ${average}\n${[1, 2, 3, 4, 5].map((n) => `${n}/5 · ${summary.find((row) => row.rating === n)?._count._all ?? 0}`).join("\n")}`), session, route, "staff");
    }
    default: return notFound(session);
  }
}

function input(id: string, label: string, required: boolean, max: number, long = false) {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder()
    .setCustomId(id).setLabel(label).setStyle(long ? TextInputStyle.Paragraph : TextInputStyle.Short)
    .setRequired(required).setMaxLength(max));
}

async function feedbackFromDm(interaction: Interaction, ticketId: string, score: string) {
  if (interaction.isButton() && /^[1-5]$/.test(score)) {
    const ticket = await db.ticket.findFirst({
      where: { id: ticketId, ownerId: interaction.user.id, status: "CLOSED", hubFeedback: { is: null } }, select: { id: true },
    });
    if (ticket) {
      await interaction.showModal(new ModalBuilder().setTitle(`Valutazione ${score}/5`)
        .setCustomId(`rhub:feedback:${ticketId}:${score}`).addComponents(input("comment", "Commento facoltativo", false, 800, true)));
      return;
    }
  }
  const result = interaction.isModalSubmit() ? await rateHubTicket(
    interaction.user.id, ticketId, Number(score), interaction.fields.getTextInputValue("comment"),
  ) : "DENIED";
  const copy = result === "OK"
    ? { title: "Valutazione registrata", description: "Grazie per la tua valutazione." }
    : result === "DUPLICATE"
      ? { title: "Valutazione già registrata", description: "Per questo ticket è già presente una valutazione." }
      : { title: "Valutazione non disponibile", description: "Non è possibile valutare questo ticket." };
  const container = panel({ ...copy, accentColor: null });
  await interaction.reply({ ...v2Message(container), flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, allowedMentions: mentions });
}

async function showModal(ctx: Context, interaction: ButtonInteraction, route: string, arg?: string, value?: string) {
  const { session, actor } = ctx;
  const modal = new ModalBuilder().setCustomId(`rhub:${session.id}:${route}${arg ? `:${arg}` : ""}${value ? `:${value}` : ""}`);
  if (route === "search" && actor.permissions.has("hub.players.search")) {
    modal.setTitle("Ricerca giocatore").addComponents(input("q", "Username, Steam, personaggio o ID pratica", true, 100));
  } else if (route === "call" && actor.permissions.has("hub.convocations.manage")) {
    modal.setTitle("Convoca giocatore adesso").addComponents(input("user", "ID Discord del giocatore", true, 20),
      input("reason", "Motivazione da comunicare", true, 400, true));
  } else if (route === "rate" && arg && /^[1-5]$/.test(value ?? "")) {
    const ticket = await db.ticket.findFirst({ where: { id: arg, ownerId: actor.discordId, status: "CLOSED", hubFeedback: { is: null } }, select: { id: true } });
    if (ticket) modal.setTitle(`Valutazione ${value}/5`).addComponents(input("comment", "Commento facoltativo", false, 800, true));
  } else if (route === "close" && arg && await canCloseHubTicket(actor, arg)) {
    modal.setTitle("Conferma chiusura del ticket").addComponents(input("reason", "Motivo della chiusura", true, 300, true));
  }
  if (!modal.data.title) return false;
  await interaction.showModal(modal);
  return true;
}

async function submitModal(ctx: Context, interaction: ModalSubmitInteraction, route: string, arg?: string, value?: string) {
  const { session, actor } = ctx;
  if (route === "search" && actor.permissions.has("hub.players.search")) {
    const rows = await searchHubPlayers(actor, interaction.fields.getTextInputValue("q"));
    return nav(screen("RIVERSIDE PLAYER FILE", rows.length ? rows.map((row) =>
      `${row.discordUsername ?? "Profilo"} · Discord ID: ${row.discordId ?? "—"}\n${[row.icFirstName, row.icLastName].filter(Boolean).join(" ") || "Personaggio non registrato"} · Whitelist: ${row.whitelistStatus}`,
    ).join("\n\n") : "Nessuna corrispondenza.", "RIVERSIDE HUB / STAFF CONTROL / RICERCA"), session, "search", "staff");
  }
  if (route === "call" && actor.permissions.has("hub.convocations.manage")) {
    const id = interaction.fields.getTextInputValue("user").trim();
    const reason = interaction.fields.getTextInputValue("reason").trim();
    if (!/^\d{17,20}$/.test(id) || id === actor.discordId || !reason) return denied(session, "DATI NON VALIDI");
    const result = await callUserToAssistance(interaction.client, { discordId: id, reason: "DISCORD", note: reason }, interaction.user.tag);
    return nav(screen("CONVOCAZIONE REGISTRATA", result, "RIVERSIDE HUB / STAFF CONTROL", GREEN), session, undefined, "staffcalls");
  }
  if (route === "rate" && arg && /^[1-5]$/.test(value ?? "")) {
    const result = await rateHubTicket(actor.discordId, arg, Number(value), interaction.fields.getTextInputValue("comment"));
    if (result === "DENIED") return notFound(session);
    const title = result === "OK" ? "VALUTAZIONE REGISTRATA" : result === "DUPLICATE" ? "OPERAZIONE GIÀ REGISTRATA" : "RIPROVA";
    return nav(screen(title, result === "OK" ? "Grazie per la tua valutazione." : result === "DUPLICATE"
      ? "Per questo ticket è già presente una valutazione." : "La pratica è stata aggiornata. Aprila di nuovo."), session, undefined, "feedback");
  }
  if (route === "close" && arg) {
    if (!await canCloseHubTicket(actor, arg)) return notFound(session);
    const reason = interaction.fields.getTextInputValue("reason").trim();
    if (!reason) return denied(session, "DATI NON VALIDI", "Inserisci il motivo della chiusura.");
    const result = await closeTicket(interaction.client, arg, actor.discordId, interaction.user.tag, reason);
    return nav(screen("OPERAZIONE COMPLETATA", result, "RIVERSIDE HUB / STAFF CONTROL", GREEN), session, undefined, "stafftickets");
  }
  return denied(session);
}

export async function handleHub(interaction: Interaction): Promise<void> {
  const [, token, route, arg, value] = interaction.customId.split(":");
  if (token === "feedback" && !interaction.guildId) {
    await feedbackFromDm(interaction, route ?? "", arg ?? "");
    return;
  }
  const guildId = interaction.guildId;
  if (!guildId || guildId !== process.env.DISCORD_GUILD_ID) {
    await interaction.reply({ ...v2Message(screen("AREA NON DISPONIBILE", "Apri il Riverside Hub dal server ufficiale.")), flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2 });
    return;
  }
  const entry = token === "open" && interaction.isButton() && branches.has(route ?? "");
  const session = entry ? null : privateSession(interaction, token ?? "");
  const modalButton = interaction.isButton() && (route === "search" || route === "rate" || route === "call" || route === "close");
  if (!modalButton) {
    if (session && interaction.isMessageComponent() && interaction.message.flags.has(MessageFlags.Ephemeral)) await interaction.deferUpdate();
    else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  }
  const send = async (container: ReturnType<typeof screen>) => {
    const payload = { ...v2Message(container), allowedMentions: mentions };
    if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
    else await interaction.reply({ ...payload, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
  };
  const config = await db.hubPanel.findUnique({ where: { guildId } });
  const publicEntry = entry && interaction.isButton() && config?.channelId === interaction.channelId && config.messageId === interaction.message.id;
  if (!config || (!publicEntry && (!session || config.channelId !== session.channelId))) {
    await send(screen("SESSIONE SCADUTA", "Per ragioni di sicurezza, questa schermata non è più attiva. Accedi nuovamente dal Riverside Hub.", "RIVERSIDE HUB", AMBER));
    return;
  }
  try {
    const member = await interaction.guild?.members.fetch({ user: interaction.user.id, force: true });
    if (!member) throw new Error("Utente non presente nel server.");
    const actor = await resolveHubActor(interaction.user.id, [...member.roles.cache.keys()]);
    const ctx: Context = { interaction, session: session ?? createSession(interaction.user.id, guildId, config.channelId), actor, template: readHubTemplate(config.template) };
    if (modalButton) {
      if (!await showModal(ctx, interaction, route!, arg, value)) await send(denied(ctx.session));
    } else if (interaction.isModalSubmit()) {
      await send(await submitModal(ctx, interaction, route ?? "", arg, value));
    } else {
      const selected = interaction.isStringSelectMenu() && interaction.componentType === ComponentType.StringSelect ? interaction.values[0] : undefined;
      await send(await render(ctx, route ?? "", arg, selected));
    }
  } catch (error) {
    console.error("[hub] interazione non completata", error);
    await send(screen("OPERAZIONE NON COMPLETATA", "Riprova dal Riverside Hub. Se il problema persiste, contatta lo staff.", "RIVERSIDE HUB", AMBER));
  }
}
