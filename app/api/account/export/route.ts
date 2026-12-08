import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Esporta i dati personali dell'utente in formato JSON (portabilità GDPR). */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Accesso richiesto." }, { status: 401 });
  }

  const [profile, background, whitelist, tenders, appointments, notifications, acceptances] =
    await Promise.all([
      prisma.userProfile.findUnique({ where: { userId: user.id } }),
      prisma.background.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
      }),
      prisma.whitelistApplication.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: { answers: { orderBy: { order: "asc" } } },
      }),
      prisma.tenderApplication.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        include: {
          tender: { select: { name: true, slug: true } },
          answers: { orderBy: { order: "asc" } },
        },
      }),
      prisma.appointment.findMany({
        where: { userId: user.id },
        orderBy: { date: "desc" },
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.regulationAcceptance.findMany({
        where: { userId: user.id },
        include: { regulation: { select: { version: true, title: true } } },
      }),
    ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: {
      discordId: user.discordId,
      username: user.username,
      globalName: user.globalName,
      email: user.email,
      steamHex: user.steamHex,
      steamId: user.steamId,
      phone: user.phone,
      verificationStatus: user.verificationStatus,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    },
    profile,
    regulationAcceptances: acceptances,
    backgrounds: background.map((entry) => ({
      status: entry.status,
      version: entry.version,
      submittedAt: entry.submittedAt,
      createdAt: entry.createdAt,
      data: JSON.parse(entry.data || "{}"),
    })),
    whitelistApplications: whitelist,
    tenderApplications: tenders,
    appointments,
    notifications,
  };

  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "personal_data_export",
      entityType: "user",
      entityId: user.id,
      meta: JSON.stringify({ format: "json" }),
    },
  });

  const filename = `riverside-dati-${user.username.replace(/[^\w-]/g, "")}-${new Date()
    .toISOString()
    .slice(0, 10)}.json`;

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
