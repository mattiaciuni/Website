import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { config, discordOAuthConfigured } from "@/lib/config";
import { buildAuthorizeUrl } from "@/lib/discord";
import { rateLimitByIp } from "@/lib/rate-limit";
import { clientMeta } from "@/lib/auth";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "rsrp_oauth_state";
const NEXT_COOKIE = "rsrp_oauth_next";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const meta = await clientMeta();
  const limit = rateLimitByIp(meta.ip, "oauth_login", 20, 60_000);
  if (!limit.ok) {
    return NextResponse.redirect(new URL("/login?errore=rate", url.origin));
  }

  if (!discordOAuthConfigured) {
    return NextResponse.redirect(new URL("/login?errore=oauth_non_configurato", url.origin));
  }

  const state = randomBytes(24).toString("hex");
  const next = url.searchParams.get("next") || "/dashboard";
  const store = await cookies();
  const secure = config.isProd;

  store.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });
  store.set(NEXT_COOKIE, next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard", {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 600,
  });

  return NextResponse.redirect(buildAuthorizeUrl(state));
}
