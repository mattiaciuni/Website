import "server-only";

import { config } from "@/lib/config";

const API = "https://discord.com/api/v10";

export type DiscordEmbedField = { name: string; value: string; inline?: boolean };

export type DiscordEmbed = {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
  author?: { name: string; icon_url?: string };
  thumbnail?: { url: string };
};

export type DiscordUser = {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
  email?: string | null;
  verified?: boolean;
};

export type GuildMember = {
  user?: { id: string; username: string; global_name?: string | null; avatar?: string | null };
  nick?: string | null;
  roles: string[];
  joined_at?: string;
};

export class DiscordError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "DiscordError";
  }
}

async function discordFetch<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: token } : {}),
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = "";
    try {
      const body = (await res.json()) as { message?: string; code?: number };
      detail = body?.message || "";
    } catch {
      /* ignore */
    }
    throw new DiscordError(
      `Discord API ${res.status}${detail ? `: ${detail}` : ""}`,
      res.status
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function buildAuthorizeUrl(state: string) {
  const params = new URLSearchParams({
    client_id: config.discord.clientId,
    redirect_uri: config.discord.redirectUri,
    response_type: "code",
    scope: config.discord.scopes,
    state,
    prompt: "consent",
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export async function exchangeCode(code: string) {
  if (!config.discord.clientId || !config.discord.clientSecret) {
    throw new DiscordError("OAuth2 Discord non configurato");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.discord.redirectUri,
    client_id: config.discord.clientId,
    client_secret: config.discord.clientSecret,
  });

  const res = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new DiscordError(`Scambio token fallito (${res.status}) ${text.slice(0, 200)}`, res.status);
  }

  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    token_type: string;
    scope: string;
    expires_in: number;
  };
}

export async function fetchDiscordUser(accessToken: string) {
  return discordFetch<DiscordUser>("/users/@me", {}, `Bearer ${accessToken}`);
}

export async function fetchGuildMember(userId: string): Promise<GuildMember | null> {
  if (!config.discord.botToken || !config.discord.guildId) {
    throw new DiscordError("Bot Discord non configurato");
  }
  try {
    return await discordFetch<GuildMember>(
      `/guilds/${config.discord.guildId}/members/${userId}`,
      {},
      `Bot ${config.discord.botToken}`
    );
  } catch (error) {
    if (error instanceof DiscordError && error.status === 404) return null;
    throw error;
  }
}

export async function addGuildRole(userId: string, roleId: string) {
  if (!config.discord.botToken || !config.discord.guildId) {
    throw new DiscordError("Bot Discord non configurato");
  }
  await discordFetch(
    `/guilds/${config.discord.guildId}/members/${userId}/roles/${roleId}`,
    { method: "PUT" },
    `Bot ${config.discord.botToken}`
  );
}

export async function removeGuildRole(userId: string, roleId: string) {
  if (!config.discord.botToken || !config.discord.guildId) {
    throw new DiscordError("Bot Discord non configurato");
  }
  await discordFetch(
    `/guilds/${config.discord.guildId}/members/${userId}/roles/${roleId}`,
    { method: "DELETE" },
    `Bot ${config.discord.botToken}`
  );
}

export async function sendDirectMessage(userId: string, payload: { content?: string; embeds?: DiscordEmbed[] }) {
  if (!config.discord.botToken) throw new DiscordError("Bot Discord non configurato");
  const channel = await discordFetch<{ id: string }>(
    "/users/@me/channels",
    { method: "POST", body: JSON.stringify({ recipient_id: userId }) },
    `Bot ${config.discord.botToken}`
  );
  return discordFetch(
    `/channels/${channel.id}/messages`,
    { method: "POST", body: JSON.stringify(payload) },
    `Bot ${config.discord.botToken}`
  );
}

export async function sendWebhook(
  url: string,
  payload: { content?: string; username?: string; avatar_url?: string; embeds?: DiscordEmbed[] }
) {
  if (!url) throw new DiscordError("Webhook non configurato");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: payload.username || "Riverside RP",
      ...payload,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new DiscordError(`Webhook HTTP ${res.status} ${text.slice(0, 160)}`, res.status);
  }
}

export const COLORS = {
  brand: 0x2f8dff,
  success: 0x22c55e,
  danger: 0xef4444,
  warning: 0xf59e0b,
  neutral: 0x64748b,
  cyan: 0x22d3ee,
};
