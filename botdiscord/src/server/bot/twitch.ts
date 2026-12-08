// Client minimale Twitch Helix (API ufficiali) con cache del token app.
// Rispetta i rate limit: una sola chiamata per ciclo di polling.

export type TwitchStream = {
  id: string;
  userLogin: string;
  userName: string;
  title: string;
  gameName: string;
  thumbnailUrl: string;
  startedAt: string;
};

type TokenCache = { token: string; expiresAt: number };
let tokenCache: TokenCache | null = null;

export function twitchConfigured(): boolean {
  return Boolean(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);
}

async function getAppToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Credenziali Twitch non configurate");

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "client_credentials",
  });
  const response = await fetch("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) {
    throw new Error(`Twitch token HTTP ${response.status}`);
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  tokenCache = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return tokenCache.token;
}

/** Restituisce le dirette attive per i login richiesti (max 100 per chiamata). */
export async function fetchLiveStreams(logins: string[]): Promise<Map<string, TwitchStream>> {
  const result = new Map<string, TwitchStream>();
  const unique = [...new Set(logins.map((login) => login.trim().toLowerCase()).filter(Boolean))];
  if (unique.length === 0) return result;

  const token = await getAppToken();
  const clientId = process.env.TWITCH_CLIENT_ID!;

  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const params = new URLSearchParams();
    for (const login of chunk) params.append("user_login", login);
    const response = await fetch(`https://api.twitch.tv/helix/streams?${params.toString()}`, {
      headers: { "Client-Id": clientId, Authorization: `Bearer ${token}` },
    });
    if (response.status === 401) {
      tokenCache = null;
      throw new Error("Twitch token non valido (401)");
    }
    if (!response.ok) {
      throw new Error(`Twitch streams HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      data: {
        id: string;
        user_login: string;
        user_name: string;
        title: string;
        game_name: string;
        thumbnail_url: string;
        started_at: string;
      }[];
    };
    for (const stream of data.data) {
      result.set(stream.user_login.toLowerCase(), {
        id: stream.id,
        userLogin: stream.user_login,
        userName: stream.user_name,
        title: stream.title,
        gameName: stream.game_name,
        thumbnailUrl: stream.thumbnail_url
          .replace("{width}", "640")
          .replace("{height}", "360"),
        startedAt: stream.started_at,
      });
    }
  }
  return result;
}
