import "dotenv/config";

/** Verifica con la REST API Discord (senza gateway) configurazione e permessi del bot. */
const token = process.env.DISCORD_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
if (!token || !guildId) throw new Error("DISCORD_TOKEN o DISCORD_GUILD_ID mancanti");

const api = "https://discord.com/api/v10";
const headers = { Authorization: `Bot ${token}` };

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${api}${path}`, { headers });
  if (!response.ok) {
    throw new Error(`${path} → HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
  }
  return (await response.json()) as T;
}

type Role = { id: string; name: string; color: number; position: number };
type Channel = { id: string; name: string; type: number; parent_id?: string | null };
type Member = { nick?: string | null; roles: string[] };

async function main(): Promise<void> {
  const me = await get<{ id: string; username: string }>("/users/@me");
  console.log(`bot: ${me.username} (${me.id})`);

  const guild = await get<{ name: string; member_count?: number; owner_id: string }>(
    `/guilds/${guildId}?with_counts=true`,
  );
  console.log(`server: ${guild.name} · membri ${guild.member_count ?? "n/d"} · owner ${guild.owner_id}`);

  const botMember = await get<Member>(`/guilds/${guildId}/members/${me.id}`);
  console.log(`bot nel server: sì · ruoli ${botMember.roles.length}`);

  const roles = await get<(Role & { permissions: string })[]>(`/guilds/${guildId}/roles`);

  const PERMISSIONS: Record<string, bigint> = {
    ADMINISTRATOR: 1n << 3n,
    MANAGE_CHANNELS: 1n << 4n,
    MANAGE_ROLES: 1n << 28n,
    MANAGE_MESSAGES: 1n << 13n,
    KICK_MEMBERS: 1n << 1n,
    BAN_MEMBERS: 1n << 2n,
    MODERATE_MEMBERS: 1n << 40n,
    VIEW_CHANNEL: 1n << 10n,
    SEND_MESSAGES: 1n << 11n,
    EMBED_LINKS: 1n << 14n,
    ATTACH_FILES: 1n << 15n,
    READ_MESSAGE_HISTORY: 1n << 16n,
  };
  let botPermissions = 0n;
  for (const role of roles) {
    if (role.id === guildId || botMember.roles.includes(role.id)) botPermissions |= BigInt(role.permissions);
  }
  const granted = Object.entries(PERMISSIONS)
    .filter(([, bit]) => (botPermissions & bit) === bit)
    .map(([name]) => name);
  console.log(`permessi bot: ${granted.join(", ") || "nessuno"}`);
  console.log(`ruoli: ${roles.length}`);
  for (const id of [process.env.VERIFIED_ROLE_ID, process.env.WHITELIST_ROLE_ID]) {
    if (!id) continue;
    const role = roles.find((candidate) => candidate.id === id);
    console.log(`ruolo ${id}: ${role ? role.name : "NON TROVATO nel server"}`);
  }
  const owner = roles.find((role) => role.position === Math.max(...roles.map((r) => r.position)));
  console.log(`ruolo più alto: ${owner?.name}`);

  const channels = await get<Channel[]>(`/guilds/${guildId}/channels`);
  const category = channels.find((channel) => channel.id === process.env.LOG_CATEGORY_ID);
  console.log(`categoria log: ${category ? `${category.name} (${category.type === 4 ? "categoria" : "tipo " + category.type})` : "NON TROVATA"}`);
  const logChannels = channels.filter((channel) => channel.parent_id === process.env.LOG_CATEGORY_ID);
  console.log(`canali nella categoria log: ${logChannels.length}${logChannels.length ? " → " + logChannels.map((c) => c.name).join(", ") : ""}`);

  for (const id of [process.env.MEMBER_COUNTER_CHANNEL_ID, "1579487314088829004"]) {
    if (!id) continue;
    const channel = channels.find((candidate) => candidate.id === id);
    console.log(`canale contatore ${id}: ${channel ? channel.name : "non visibile/non trovato"}`);
    break;
  }

  const founder = process.env.DISCORD_FOUNDER_ID;
  if (founder) {
    try {
      const member = await get<Member>(`/guilds/${guildId}/members/${founder}`);
      console.log(`fondatore ${founder}: nel server, ruoli ${member.roles.length}`);
    } catch (error) {
      console.log(`fondatore ${founder}: ${error instanceof Error ? error.message : "errore"}`);
    }
  }
}

main().catch((error) => {
  console.error("verifica fallita:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
