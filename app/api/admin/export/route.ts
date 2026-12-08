import { NextResponse } from "next/server";
import { getSessionUser, hasPermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, toCsv } from "@/lib/utils";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;

function csvResponse(filename: string, rows: Row[], headers: string[]) {
  const body = toCsv(rows, headers) || `${headers.join(";")}\r\n`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Non autenticato." }, { status: 401 });
  }
  if (!hasPermission(user, "data.export")) {
    return NextResponse.json({ error: "Permesso di esportazione mancante." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") ?? "";
  const status = searchParams.get("status") ?? "";
  const verification = searchParams.get("verification") ?? "";
  const stamp = new Date().toISOString().slice(0, 10);

  switch (type) {
    case "users": {
      const users = await prisma.user.findMany({
        where: verification ? { verificationStatus: verification } : undefined,
        orderBy: { createdAt: "desc" },
        include: { roles: { include: { role: { select: { name: true } } } } },
      });
      return csvResponse(
        `utenti-${stamp}.csv`,
        users.map((item) => ({
          id: item.id,
          discordId: item.discordId,
          username: item.username,
          globalName: item.globalName ?? "",
          email: item.email ?? "",
          steamHex: item.steamHex ?? "",
          steamId: item.steamId ?? "",
          verificato: item.verificationStatus,
          sospeso: item.isSuspended ? "sì" : "no",
          ruoli: item.roles.map((role) => role.role.name).join(", "),
          registrato: formatDate(item.createdAt, true),
          ultimoAccesso: formatDate(item.lastLoginAt, true),
        })),
        [
          "id",
          "discordId",
          "username",
          "globalName",
          "email",
          "steamHex",
          "steamId",
          "verificato",
          "sospeso",
          "ruoli",
          "registrato",
          "ultimoAccesso",
        ]
      );
    }

    case "whitelist": {
      const applications = await prisma.whitelistApplication.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { email: true } } },
      });
      return csvResponse(
        `whitelist-${stamp}.csv`,
        applications.map((item) => ({
          numero: item.applicationNumber,
          nome: item.icName ?? "",
          cognome: item.icSurname ?? "",
          ooc: item.oocName ?? "",
          discord: item.discordUsername,
          email: item.user.email ?? "",
          steamHex: item.steamHex ?? "",
          stato: item.status,
          punteggio: item.score,
          massimo: item.maxScore,
          inviata: formatDate(item.submittedAt, true),
          decisa: formatDate(item.decidedAt, true),
        })),
        [
          "numero",
          "nome",
          "cognome",
          "ooc",
          "discord",
          "email",
          "steamHex",
          "stato",
          "punteggio",
          "massimo",
          "inviata",
          "decisa",
        ]
      );
    }

    case "applications": {
      const applications = await prisma.tenderApplication.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: "desc" },
        include: {
          tender: { select: { name: true, category: true } },
          user: { select: { email: true } },
        },
      });
      return csvResponse(
        `candidature-${stamp}.csv`,
        applications.map((item) => ({
          numero: item.applicationNumber,
          bando: item.tender.name,
          categoria: item.tender.category,
          nome: item.icName ?? "",
          cognome: item.icSurname ?? "",
          discord: item.discordUsername,
          email: item.user.email ?? "",
          steamHex: item.steamHex ?? "",
          stato: item.status,
          inviata: formatDate(item.submittedAt, true),
          decisa: formatDate(item.decidedAt, true),
        })),
        [
          "numero",
          "bando",
          "categoria",
          "nome",
          "cognome",
          "discord",
          "email",
          "steamHex",
          "stato",
          "inviata",
          "decisa",
        ]
      );
    }

    case "background": {
      const backgrounds = await prisma.background.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: "desc" },
        include: { user: { select: { username: true, email: true, steamHex: true } } },
      });
      return csvResponse(
        `background-${stamp}.csv`,
        backgrounds.map((item) => ({
          id: item.id,
          utente: item.user.username,
          email: item.user.email ?? "",
          steamHex: item.user.steamHex ?? "",
          versione: item.version,
          stato: item.status,
          inviato: formatDate(item.submittedAt, true),
          revisionato: formatDate(item.reviewedAt, true),
        })),
        ["id", "utente", "email", "steamHex", "versione", "stato", "inviato", "revisionato"]
      );
    }

    case "appointments": {
      const appointments = await prisma.appointment.findMany({
        where: status ? { status } : undefined,
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
      });
      return csvResponse(
        `appuntamenti-${stamp}.csv`,
        appointments.map((item) => ({
          riferimento: item.reference,
          servizio: item.service,
          categoria: item.category,
          personaggio: item.characterName,
          telefono: item.phone,
          data: item.date,
          inizio: item.startTime,
          fine: item.endTime,
          stato: item.status,
          creato: formatDate(item.createdAt, true),
        })),
        [
          "riferimento",
          "servizio",
          "categoria",
          "personaggio",
          "telefono",
          "data",
          "inizio",
          "fine",
          "stato",
          "creato",
        ]
      );
    }

    case "notifications": {
      const logs = await prisma.notificationLog.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: "desc" },
        take: 5000,
      });
      return csvResponse(
        `notifiche-${stamp}.csv`,
        logs.map((item) => ({
          canale: item.channel,
          evento: item.event,
          esito: item.status,
          riferimento: item.reference ?? "",
          errore: item.error ?? "",
          data: formatDate(item.createdAt, true),
        })),
        ["canale", "evento", "esito", "riferimento", "errore", "data"]
      );
    }

    case "audit": {
      const logs = await prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 10000,
        include: { actor: { select: { username: true } } },
      });
      return csvResponse(
        `registro-${stamp}.csv`,
        logs.map((item) => ({
          data: formatDate(item.createdAt, true),
          operatore: item.actor?.username ?? "sistema",
          azione: item.action,
          entita: item.entityType,
          idEntita: item.entityId ?? "",
          dettagli: item.meta,
          ip: item.ip ?? "",
        })),
        ["data", "operatore", "azione", "entita", "idEntita", "dettagli", "ip"]
      );
    }

    default:
      return NextResponse.json({ error: "Tipo di esportazione non valido." }, { status: 400 });
  }
}
