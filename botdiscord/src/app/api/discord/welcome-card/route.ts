import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { renderWelcomeCard } from "@/server/bot/welcome-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Anteprima PNG della card di benvenuto con i dati dell'amministratore collegato. */
export async function GET(): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response("Non autorizzato", { status: 401 });
  if (!hasPermission(user.permissions, "discord.configuration")) return new Response("Permesso negato", { status: 403 });

  const [card, guild, roles] = await Promise.all([
    db.welcomeCardConfig.findUnique({ where: { id: "main" } }),
    db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }),
    db.discordRoleSnapshot.findFirst({ orderBy: { updatedAt: "desc" } }),
  ]);
  if (!card) return new Response("Configurazione non trovata", { status: 404 });

  try {
    const buffer = await renderWelcomeCard(card, {
      displayName: user.displayName,
      username: user.displayName.toLowerCase().replace(/\s+/g, "_"),
      avatarUrl: null,
      guildName: guild?.name ?? "Riverside RP",
      memberCount: guild?.memberCount ?? 0,
    });
    void roles;
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return new Response(`Anteprima non disponibile: ${error instanceof Error ? error.message : String(error)}`, {
      status: 500,
    });
  }
}
