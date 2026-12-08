import { ButtonBuilder, ButtonStyle, type Client } from "discord.js";
import { db } from "../../lib/db";
import { recordHubNotification } from "../hub-records";
import { buttonRow, errorText, panel, text, v2Message } from "./ui";

export async function notifyHub(
  client: Client,
  input: Parameters<typeof recordHubNotification>[0],
  options: { feedback?: boolean } = {},
) {
  const record = await recordHubNotification(input);
  const claimed = await db.hubNotification.updateMany({
    where: { id: record.id, dmStatus: "NOT_REQUESTED" }, data: { dmStatus: "SENDING" },
  });
  if (!claimed.count) return;
  const container = panel({ title: errorText(input.title), description: errorText(input.body), accentColor: null });
  if (options.feedback && input.ticketId) {
    container.addTextDisplayComponents(text(errorText("LA TUA OPINIONE CONTA\nCome valuti l’assistenza ricevuta dal team Riverside RP?")));
    container.addActionRowComponents(buttonRow(...[1, 2, 3, 4, 5].map((score) =>
      new ButtonBuilder().setStyle(ButtonStyle.Secondary).setCustomId(`rhub:feedback:${input.ticketId}:${score}`).setLabel(String(score)))));
  }
  const sent = await client.users.fetch(input.discordId).then((user) =>
    user.send({ ...v2Message(container), allowedMentions: { parse: [] } })).catch(() => null);
  await db.hubNotification.update({
    where: { id: record.id }, data: { dmStatus: sent ? "DELIVERED" : "FAILED", dmSentAt: sent ? new Date() : null },
  });
}
