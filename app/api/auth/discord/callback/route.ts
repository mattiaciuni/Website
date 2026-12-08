import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { config, discordOAuthConfigured } from "@/lib/config";
import { exchangeCode, fetchDiscordUser } from "@/lib/discord";
import { createSession, safeNextPath, syncUserRoles } from "@/lib/auth";
import { dispatchEvent, staffEmbed, COLORS, adminLink } from "@/lib/notify";
import { verifyDiscordUser } from "@/lib/verification";
import { logAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

const STATE_COOKIE = "rsrp_oauth_state";
const NEXT_COOKIE = "rsrp_oauth_next";

function fail(origin: string, reason: string) {
  return NextResponse.redirect(`${origin}/login?errore=${encodeURIComponent(reason)}`);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = url.origin;
  const store = await cookies();

  if (!discordOAuthConfigured) return fail(origin, "oauth_non_configurato");

  const error = url.searchParams.get("error");
  if (error) return fail(origin, "accesso_annullato");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expectedState = store.get(STATE_COOKIE)?.value;
  const next = safeNextPath(store.get(NEXT_COOKIE)?.value, "/dashboard");

  store.delete(STATE_COOKIE);
  store.delete(NEXT_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    return fail(origin, "state_non_valido");
  }

  let discordUser;
  let scope = "";
  try {
    const token = await exchangeCode(code);
    scope = token.scope;
    discordUser = await fetchDiscordUser(token.access_token);
  } catch (err) {
    console.error("Discord OAuth error", err);
    return fail(origin, "oauth_fallito");
  }

  if (!discordUser?.id) return fail(origin, "profilo_non_disponibile");

  const existing = await prisma.user.findUnique({ where: { discordId: discordUser.id } });

  const user = await prisma.user.upsert({
    where: { discordId: discordUser.id },
    update: {
      username: discordUser.username,
      globalName: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
      email: discordUser.email ?? undefined,
      lastLoginAt: new Date(),
    },
    create: {
      discordId: discordUser.id,
      username: discordUser.username,
      globalName: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
      email: discordUser.email ?? null,
      lastLoginAt: new Date(),
    },
  });

  await prisma.discordAccount.upsert({
    where: { discordId: discordUser.id },
    update: {
      userId: user.id,
      username: discordUser.username,
      globalName: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
      email: discordUser.email ?? null,
      scope,
      verifiedAt: new Date(),
    },
    create: {
      userId: user.id,
      discordId: discordUser.id,
      username: discordUser.username,
      globalName: discordUser.global_name ?? null,
      avatar: discordUser.avatar ?? null,
      email: discordUser.email ?? null,
      scope,
      verifiedAt: new Date(),
    },
  });

  await syncUserRoles(user.id, user.discordId, []).catch(() => null);

  // Verifica automatica solo se il bot è configurato: non blocca il login in caso di errore.
  if (config.discord.botToken && config.discord.guildId) {
    await verifyDiscordUser({ id: user.id, discordId: user.discordId }).catch(() => null);
  }

  if (!existing) {
    await dispatchEvent({
      user: { id: user.id, discordId: user.discordId },
      notification: {
        type: "welcome",
        title: "Benvenuto a Riverside RP",
        body: "Il tuo account è collegato. Completa la verifica Discord, scrivi il background e richiedi la whitelist.",
        link: "/dashboard",
      },
      staff: {
        channel: "admin",
        event: "new_registration",
        embed: staffEmbed({
          title: "Nuova registrazione",
          description: `**${discordUser.global_name || discordUser.username}** si è registrato sul portale.`,
          color: COLORS.brand,
          url: adminLink(`/admin/utenti/${user.id}`),
          fields: [
            { name: "Username", value: `\`${discordUser.username}\``, inline: true },
            { name: "Discord ID", value: `\`${discordUser.id}\``, inline: true },
            { name: "Email", value: discordUser.email || "non autorizzata", inline: true },
          ],
        }),
      },
    }).catch(() => null);
  }

  await createSession(user.id);
  await logAudit({
    actorId: user.id,
    action: existing ? "login" : "register",
    entityType: "user",
    entityId: user.id,
  });

  if (user.isSuspended) {
    return NextResponse.redirect(`${origin}/sospeso`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
