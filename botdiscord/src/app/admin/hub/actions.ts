"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { assertPermission, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { HUB_AREAS, HUB_CHANNEL_ID, readHubTemplate } from "@/lib/hub-template";
import { json } from "@/lib/json";
import { claimHubTicket, rateHubTicket, readHubNotifications } from "@/server/hub-records";
import { resolveWebHubActor } from "@/server/hub-web";
import { canCloseHubTicket } from "@/server/hub-access";

function field(data: FormData, key: string): string {
  return String(data.get(key) ?? "").trim();
}

export async function saveHubPanelAction(data: FormData) {
  const user = await assertPermission("hub.configure");
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!guildId) throw new Error("Server Discord non configurato.");
  const channelId = field(data, "channelId");
  const streamerRoleId = field(data, "streamerRoleId");
  const expectedVersion = Number(field(data, "version"));
  const explicit = field(data, "mode") === "publish";
  if (!/^\d{17,20}$/.test(channelId) || !/^\d{17,20}$/.test(streamerRoleId)) throw new Error("Canale o ruolo Discord non valido.");
  const [channel, role] = await Promise.all([
    db.discordChannelSnapshot.findUnique({ where: { channelId }, select: { type: true } }),
    db.discordRoleSnapshot.findUnique({ where: { roleId: streamerRoleId }, select: { roleId: true } }),
  ]);
  if (!channel || !["Testuale", "GuildText", "0"].includes(channel.type)) throw new Error("Il canale deve essere un canale testuale sincronizzato.");
  if (!role || streamerRoleId === guildId) throw new Error("Il ruolo Streamer deve essere un ruolo specifico di Riverside.");
  const template = readHubTemplate({
    title: field(data, "title"), tagline: field(data, "tagline"), intro: field(data, "intro"), footer: field(data, "footer"),
    color: field(data, "color"), banner: field(data, "banner"), streamerRoleId, readOnly: data.has("readOnly"),
    areas: HUB_AREAS.map((area) => ({
      key: area.key, label: field(data, `${area.key}.label`), button: field(data, `${area.key}.button`),
      description: field(data, `${area.key}.description`), visible: data.has(`${area.key}.visible`),
      position: Number(field(data, `${area.key}.position`)),
    })),
  });
  if (!template.areas.some((area) => area.visible)) throw new Error("Lascia visibile almeno un’area.");
  await db.$transaction(async (tx) => {
    const current = await tx.hubPanel.findUnique({ where: { guildId } });
    if ((current?.version ?? 0) !== expectedVersion) throw new Error("Configurazione aggiornata da un altro operatore: ricarica la pagina.");
    if (current?.messageId && current.channelId !== channelId) throw new Error("Il canale del pannello già pubblicato non può essere modificato da un semplice aggiornamento.");
    const changed = !current || current.channelId !== channelId || JSON.stringify(readHubTemplate(current.template)) !== JSON.stringify(template);
    if (!changed && !explicit && current?.syncStatus !== "ERROR") return;
    const queue = Boolean(current?.messageId || explicit);
    const values = { template: json(template), channelId, updatedBy: user.id, syncStatus: queue ? "PENDING" : "DRAFT", syncError: null };
    if (current) {
      const saved = await tx.hubPanel.updateMany({ where: { guildId, version: expectedVersion }, data: { ...values, version: { increment: Number(changed) } } });
      if (!saved.count) throw new Error("Configurazione cambiata: ricarica la pagina.");
    } else {
      await tx.hubPanel.create({ data: { ...values, guildId, channelId: channelId || HUB_CHANNEL_ID } });
    }
    if (queue) await tx.botCommand.create({ data: {
      type: "HUB_SYNC_PANEL", createdBy: user.email, payload: { guildId, explicit, actorTag: user.displayName },
    } });
    await tx.logEntry.create({ data: {
      eventId: randomUUID(), type: "SYSTEM", module: "hub", action: explicit ? "Pubblicazione Hub richiesta" : "Template Hub salvato",
      description: "Configurazione aggiornata dal Panel Studio", actorId: user.id, actorTag: user.displayName,
      meta: { guildId, channelId, previousVersion: expectedVersion, version: current ? expectedVersion + Number(changed) : 1, origin: "web" },
    } });
  });
  revalidatePath("/admin/hub");
}

export async function claimHubTicketAction(data: FormData) {
  const user = await requireUser();
  const actor = await resolveWebHubActor(user);
  if (!actor) throw new Error("Account Discord non collegato o non verificabile.");
  const result = await claimHubTicket(actor, field(data, "ticketId"), user.displayName, "web");
  revalidatePath("/admin/hub");
  revalidatePath("/admin/tickets");
  redirect(`/admin/hub?result=${result.status}`);
}

export async function callHubUserAction(data: FormData) {
  const user = await requireUser();
  const actor = await resolveWebHubActor(user);
  if (!actor?.permissions.has("hub.convocations.manage")) throw new Error("Autorizzazione Hub insufficiente.");
  const discordId = field(data, "discordId");
  const reason = field(data, "reason").slice(0, 400);
  if (!/^\d{17,20}$/.test(discordId) || discordId === actor.discordId || !reason) throw new Error("Dati convocazione non validi.");
  await db.botCommand.create({ data: {
    type: "HUB_CALL_USER", createdBy: user.email, payload: { guildId: process.env.DISCORD_GUILD_ID!, actorDiscordId: actor.discordId, discordId, reason },
  } });
  redirect("/admin/hub?result=QUEUED");
}

export async function closeHubTicketAction(data: FormData) {
  const user = await requireUser();
  const actor = await resolveWebHubActor(user);
  const ticketId = field(data, "ticketId");
  const reason = field(data, "reason").slice(0, 300);
  if (!actor || !reason || !await canCloseHubTicket(actor, ticketId)) throw new Error("Pratica non accessibile o motivazione mancante.");
  await db.botCommand.create({ data: {
    type: "HUB_CLOSE_TICKET", createdBy: user.email,
    payload: { guildId: process.env.DISCORD_GUILD_ID!, actorDiscordId: actor.discordId, ticketId, reason },
  } });
  redirect("/admin/hub?result=QUEUED");
}
export async function readHubNotificationAction(data: FormData) {
  const user = await requireUser();
  if (!user.discordId) throw new Error("Collega prima il tuo account Discord.");
  const id = field(data, "id");
  if (!data.has("all") && !id) return;
  await readHubNotifications(user.discordId, data.has("all") ? undefined : id);
  revalidatePath("/admin/hub");
}

export async function rateHubTicketAction(data: FormData) {
  const user = await requireUser();
  if (!user.discordId) throw new Error("Collega prima il tuo account Discord.");
  const result = await rateHubTicket(user.discordId, field(data, "ticketId"), Number(field(data, "rating")), field(data, "comment"));
  revalidatePath("/admin/hub");
  redirect(`/admin/hub?result=${result}`);
}
