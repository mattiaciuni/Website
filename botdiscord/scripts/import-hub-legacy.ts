import "dotenv/config";
import { ChannelType, REST, Routes, type APIChannel, type APIMessage } from "discord.js";
import { db } from "../src/lib/db";

const CHANNELS: Record<string, string> = {
  "1579903549519696014": "PANNELLO-RIVERSIDE",
  "1579487314751651926": "COMANDI-STAFF",
  "1579487314865037352": "TICKET",
  "1579487314865037353": "CONVALIDE",
  "1579487314865037354": "RIMBORSI-PLAYER",
  "1579487314865037355": "PERMADEATH-CONFERMATI",
  "1579487314865037356": "ATTENZIONATI-ASSISTENZA",
  "1579487314865037357": "PERMABAN",
  "1579600482916241498": "RECENSIONI-STAFF",
  "1579487314865037358": "CHIAMATI-DALLO-STAFF",
  "1579487314865037359": "RICHIAMI-FAZIONE",
  "1579487314865037360": "RICHIAMI-E-BAN",
  "1579487314865037361": "ESITO-AZIONI",
  "1579487315074748447": "ESITO-SBAN",
  "1579599492477354006": "MODULI-ASSISTENZA",
  "1579487315074748448": "MODULO-ASSISTENZA",
  "1579487315074748449": "RICHIESTA-RIVALUTAZIONE",
  "1579487315074748450": "CHIAMATI-DALLO-STAFF-VOCALE",
};

async function main() {
  const { DISCORD_GUILD_ID: guildId, DISCORD_TOKEN: token } = process.env;
  if (!guildId || !token) throw new Error("Configurazione Discord mancante.");
  const rest = new REST({ version: "10" }).setToken(token);
  const persist = process.argv.includes("--apply");
  for (const [channelId, source] of Object.entries(CHANNELS)) {
    const channel = await rest.get(Routes.channel(channelId)) as APIChannel;
    if (!("guild_id" in channel) || channel.guild_id !== guildId) throw new Error(`Canale fuori dal server: ${channelId}`);
    if (channel.type !== ChannelType.GuildText) {
      console.log(`${source}: canale vocale preservato`);
      continue;
    }
    let before: string | undefined;
    let seen = 0;
    let linked = 0;
    let imported = 0;
    for (let page = 0; page < 20; page++) {
      const options = new URLSearchParams({ limit: "100", ...(before ? { before } : {}) });
      const messages = await rest.get(Routes.channelMessages(channelId), { query: options }) as APIMessage[];
      if (!messages.length) break;
      const legacy = messages.filter((message) => message.type !== 6 &&
        !JSON.stringify(message.components).includes('"rhub:open:'));
      const requests = await db.assistanceRequest.findMany({
        where: { channelId, messageId: { in: legacy.map((message) => message.id) } }, select: { id: true, messageId: true },
      });
      const requestByMessage = new Map(requests.map((request) => [request.messageId, request.id]));
      seen += legacy.length;
      linked += requests.length;
      if (persist) {
        const reply = await db.hubLegacyMessage.createMany({
          skipDuplicates: true,
          data: legacy.map((message) => ({
            messageId: message.id, guildId, channelId, source, messageCreatedAt: new Date(message.timestamp),
            attachmentCount: message.attachments.length, embedCount: message.embeds.length,
            linkedModel: requestByMessage.has(message.id) ? "AssistanceRequest" : null,
            linkedId: requestByMessage.get(message.id),
          })),
        });
        imported += reply.count;
      }
      if (messages.length < 100) break;
      before = messages.at(-1)?.id;
      if (page === 19) throw new Error(`Limite di importazione raggiunto per ${source}; non archiviare il canale.`);
    }
    console.log(`${source}: ${seen} riferimenti, ${linked} collegati a record esistenti, ${imported} nuovi`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Importazione Hub non completata.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
