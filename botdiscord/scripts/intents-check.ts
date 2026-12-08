import "dotenv/config";
import { Client, Events, GatewayIntentBits } from "discord.js";

/** Verifica quali intent privilegiati sono abilitati per l'applicazione del bot. */
const token = process.env.DISCORD_TOKEN;
if (!token) throw new Error("DISCORD_TOKEN mancante");

type Probe = { label: string; intents: GatewayIntentBits[] };

const PROBES: Probe[] = [
  { label: "Guilds (base)", intents: [GatewayIntentBits.Guilds] },
  { label: "GuildMembers (privileged)", intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers] },
  {
    label: "MessageContent (privileged)",
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.MessageContent],
  },
];

async function probe(entry: Probe): Promise<boolean> {
  const client = new Client({ intents: entry.intents });
  try {
    await client.login(token);
    await new Promise<void>((resolve) => {
      if (client.isReady()) return resolve();
      const timer = setTimeout(resolve, 8000);
      client.once(Events.ClientReady, () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const ok = client.isReady();
    await client.destroy();
    console.log(`${entry.label}: ${ok ? "OK" : "timeout"}`);
    return ok;
  } catch (error) {
    await client.destroy().catch(() => null);
    console.log(`${entry.label}: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

async function main(): Promise<void> {
  for (const entry of PROBES) {
    await probe(entry);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
