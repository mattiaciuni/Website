import { db } from "../../lib/db";

type CacheEntry<T> = { value: T; expires: number };

const cache = new Map<string, CacheEntry<unknown>>();
const TTL_MS = 5000;

async function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const value = await loader();
  cache.set(key, { value, expires: Date.now() + TTL_MS });
  return value;
}

export function invalidateConfigCache(): void {
  cache.clear();
}

export async function getGuild() {
  return cached("guild", async () => {
    const guildId = process.env.DISCORD_GUILD_ID;
    if (!guildId) return null;
    return db.discordGuild.findUnique({ where: { discordId: guildId } });
  });
}

export async function isModuleEnabled(key: string): Promise<boolean> {
  const mod = await cached(`module:${key}`, () => db.moduleConfig.findUnique({ where: { key } }));
  // Un modulo senza configurazione esplicita è considerato attivo (default del seed).
  return mod ? mod.enabled : true;
}

export function getWelcomeConfig() {
  return cached("welcome", async () => {
    const config = await db.welcomeConfig.findUnique({ where: { id: "main" } });
    return config ?? db.welcomeConfig.create({ data: { id: "main" } });
  });
}

export function getStreamConfig() {
  return cached("stream", async () => {
    const config = await db.streamConfig.findUnique({ where: { id: "main" } });
    return config ?? db.streamConfig.create({ data: { id: "main" } });
  });
}

export function getAccessConfig() {
  return cached("access", async () => {
    const config = await db.accessFormConfig.findUnique({ where: { id: "main" } });
    return config ?? db.accessFormConfig.create({ data: { id: "main" } });
  });
}

export function listTicketCategories() {
  return cached("categories", () =>
    db.ticketCategory.findMany({ where: { enabled: true }, orderBy: [{ position: "asc" }, { label: "asc" }] }),
  );
}

export function getTicketCategory(key: string) {
  return cached(`category:${key}`, () => db.ticketCategory.findUnique({ where: { key } }));
}

export async function getNicknameRules() {
  const rules = await cached("nicknameRules", () =>
    db.nicknameRule.findMany({ where: { enabled: true }, orderBy: { priority: "desc" } }),
  );
  return rules;
}

export function brandName(): string {
  return process.env.DISCORD_BRAND_NAME || "Riverside RP";
}

export function appUrl(): string {
  return process.env.APP_URL || "http://localhost:3000";
}
