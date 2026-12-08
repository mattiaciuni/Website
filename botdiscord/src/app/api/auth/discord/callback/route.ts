import { type NextRequest, NextResponse } from "next/server";
import { createSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { DISCORD_STATE_COOKIE, discordOAuthConfig, discordOAuthError, exchangeDiscordIdentity, validDiscordState } from "@/lib/discord-oauth";

export async function GET(request: NextRequest) {
  const config = discordOAuthConfig();
  if (!config) return discordOAuthError(request, "discord-config");
  if (request.nextUrl.origin !== config.origin) return discordOAuthError(request, "discord-origin");
  const params = request.nextUrl.searchParams;
  const previous = request.cookies.get(DISCORD_STATE_COOKIE)?.value;
  const clearState = (response: NextResponse) => {
    response.cookies.set(DISCORD_STATE_COOKIE, "", { path: "/api/auth/discord", httpOnly: true, secure: config.secure, sameSite: "lax", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  };
  const fail = (reason: string) => clearState(discordOAuthError(request, reason, config.origin));
  if (!validDiscordState(params.get("state"), previous)) return fail("discord-state");
  const code = params.get("code");
  if (!code || code.length > 256 || params.has("error")) return fail("discord-annullato");
  const discordId = await exchangeDiscordIdentity(code, config).catch(() => null);
  if (!discordId) return fail("discord-fallito");

  const accounts = await db.panelUser.findMany({
    where: { OR: [{ discordId }, { member: { discordId } }] },
    select: { id: true, active: true, discordId: true, member: { select: { discordId: true } } },
    take: 2,
  });
  const account = accounts[0];
  if (accounts.length !== 1 || !account.active || (account.discordId && account.discordId !== discordId)
    || (account.member?.discordId && account.member.discordId !== discordId)) return fail("discord-negato");

  await db.panelUser.update({ where: { id: account.id }, data: { lastLoginAt: new Date() } });
  await createSession(account.id);
  return clearState(NextResponse.redirect(new URL("/admin", config.origin)));
}
