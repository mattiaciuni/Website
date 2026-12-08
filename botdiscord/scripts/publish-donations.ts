import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ButtonBuilder, ButtonStyle, ChannelType, ComponentType, MessageFlags, REST, Routes, type APIChannel, type APIMessage } from "discord.js";
import { buttonRow, panel, v2Message } from "../src/server/bot/ui";

const CHANNEL_ID = "1579487315552772165";
const CITIZEN_ROLE_ID = "1579487311996002326";
const TICKET_CHANNEL_ID = "1579487314865037352";
const TICKET_MESSAGE_ID = "1579915035147370617";
const BANNER = "come-donare.png";
const TITLE = "💎 COME DONARE | RIVERSIDE 🌴";

function paymentLink() {
  const value = process.env.DONATIONS_PAYPAL_URL?.trim();
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password
    || !["paypal.me", "www.paypal.me", "paypal.com", "www.paypal.com"].includes(url.host)) {
    throw new Error("Il link delle donazioni deve essere un indirizzo PayPal HTTPS ufficiale.");
  }
  return url.href;
}

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID;
  if (!token || !guildId) throw new Error("Configurazione Discord mancante.");
  const rest = new REST({ version: "10" }).setToken(token);
  const [channel, user, ticket, messages] = await Promise.all([
    rest.get(Routes.channel(CHANNEL_ID)) as Promise<APIChannel>,
    rest.get(Routes.user()) as Promise<{ id: string }>,
    rest.get(Routes.channelMessage(TICKET_CHANNEL_ID, TICKET_MESSAGE_ID)) as Promise<APIMessage>,
    rest.get(Routes.channelMessages(CHANNEL_ID), { query: new URLSearchParams({ limit: "50" }) }) as Promise<APIMessage[]>,
  ]);
  if (channel.type !== ChannelType.GuildText || channel.guild_id !== guildId || ticket.author.id !== user.id) {
    throw new Error("Canale donazioni o pannello ticket non verificabile.");
  }
  const options = ticket.components?.flatMap((component) => component.type === ComponentType.Container ? component.components : [component])
    .flatMap((component) => component.type === ComponentType.ActionRow ? component.components : [])
    .some((component) => component.type === ComponentType.StringSelect && component.custom_id === "ticket:open"
      && component.options.some((option) => option.value === "donazioni"));
  if (!options) throw new Error("L’opzione Ticket Donazioni non è disponibile.");
  const paypal = paymentLink();
  const description = [
    "**Vuoi sostenere Riverside RP? Puoi donare tramite PayPal. ❤️**",
    "",
    paypal ? "**1.** Apri il PayPal ufficiale dal pulsante qui sotto." : "**1.** Chiedi il link PayPal ufficiale nel **Ticket Donazioni**.",
    "**2.** Scegli l’importo e scrivi nella nota il tipo di donazione.",
    paypal ? "**3.** Dopo il pagamento, apri un **Ticket Donazioni** e comunica nome Discord e tipo di donazione."
      : "**3.** Dopo il pagamento, comunica nello stesso ticket il tuo nome Discord e il tipo di donazione.",
    "",
    "**Grazie per il supporto! 🙏**",
    `<@&${CITIZEN_ROLE_ID}>`,
  ].join("\n");
  const container = panel({ title: TITLE, description, imageUrl: `attachment://${BANNER}`, imageFirst: true, accentColor: null });
  container.addActionRowComponents(buttonRow(
    ...(paypal ? [new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("PayPal ufficiale").setURL(paypal)] : []),
    new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("Ticket Donazioni").setEmoji("🎫")
      .setURL(`https://discord.com/channels/${guildId}/${TICKET_CHANNEL_ID}/${TICKET_MESSAGE_ID}`),
  ));
  const current = messages.find((message) => message.author.id === user.id && (message.flags ?? 0) & MessageFlags.IsComponentsV2
    && message.components?.some((component) => component.type === ComponentType.Container && component.components
      .some((child) => child.type === ComponentType.TextDisplay && child.content === `## ${TITLE}`)));
  const payload = v2Message(container);
  const body = {
    flags: payload.flags, components: payload.components.map((component) => component.toJSON()),
    allowed_mentions: { parse: [], roles: current ? [] : [CITIZEN_ROLE_ID] },
    attachments: [{ id: "0", filename: BANNER }],
    ...(!current ? { nonce: `don-${CHANNEL_ID}`, enforce_nonce: true } : {}),
  };
  const files = [{ name: BANNER, data: await readFile(path.join(process.cwd(), "public", "panels", BANNER)) }];
  const sent = (current
    ? await rest.patch(Routes.channelMessage(CHANNEL_ID, current.id), { body, files })
    : await rest.post(Routes.channelMessages(CHANNEL_ID), { body, files })) as APIMessage;
  if (!sent.pinned) await rest.put(`/channels/${CHANNEL_ID}/messages/pins/${sent.id}`);
  console.log(`https://discord.com/channels/${guildId}/${CHANNEL_ID}/${sent.id}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Pubblicazione non riuscita.");
  process.exitCode = 1;
});
