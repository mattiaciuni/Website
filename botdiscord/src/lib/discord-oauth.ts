import { randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export const DISCORD_STATE_COOKIE = "riverside_discord_state";
const DISCORD_API = "https://discord.com/api/v10";

export function discordOAuthConfig() {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const configuredOrigin = process.env.APP_URL;
  if (!clientId || !clientSecret || !configuredOrigin) return null;
  try {
    const origin = new URL(configuredOrigin);
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password) return null;
    return { clientId, clientSecret, origin: origin.origin, secure: origin.protocol === "https:",
      callback: new URL("/api/auth/discord/callback", origin).href };
  } catch {
    return null;
  }
}

export function discordOAuthError(request: Request, reason: string, origin?: string) {
  return NextResponse.redirect(new URL(`/login?error=${reason}`, origin ?? request.url));
}

export function startDiscordAuthorization(config: NonNullable<ReturnType<typeof discordOAuthConfig>>) {
  const state = randomBytes(32).toString("base64url");
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.callback, response_type: "code", scope: "identify", state,
  }).toString();
  const response = NextResponse.redirect(authorize);
  response.cookies.set(DISCORD_STATE_COOKIE, state, { httpOnly: true, secure: config.secure, sameSite: "lax", maxAge: 600, path: "/api/auth/discord" });
  return response;
}

export function validDiscordState(actual: string | null, expected: string | undefined) {
  return Boolean(actual && expected && /^[a-zA-Z0-9_-]{43}$/.test(actual) && /^[a-zA-Z0-9_-]{43}$/.test(expected)
    && timingSafeEqual(Buffer.from(actual), Buffer.from(expected)));
}

export async function exchangeDiscordIdentity(code: string, config: NonNullable<ReturnType<typeof discordOAuthConfig>>) {
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret,
      redirect_uri: config.callback, grant_type: "authorization_code", code }),
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!response.ok) return null;
  const token: { access_token?: string } = await response.json();
  if (typeof token.access_token !== "string" || !token.access_token) return null;
  const identity = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { Authorization: `Bearer ${token.access_token}` }, signal: AbortSignal.timeout(6000), cache: "no-store",
  });
  if (!identity.ok) return null;
  const user: { id?: string } = await identity.json();
  return typeof user.id === "string" && /^\d{17,20}$/.test(user.id) ? user.id : null;
}
