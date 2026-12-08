import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { discordBotConfigured, discordOAuthConfigured } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET() {
  const started = Date.now();
  let database = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = "error";
  }

  return NextResponse.json(
    {
      status: database === "ok" ? "ok" : "degraded",
      database,
      integrations: {
        discordOAuth: discordOAuthConfigured,
        discordBot: discordBotConfigured,
      },
      uptimeMs: Date.now() - started,
      timestamp: new Date().toISOString(),
    },
    { status: database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
