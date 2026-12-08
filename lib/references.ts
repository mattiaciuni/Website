import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

function pad(value: number) {
  return String(value).padStart(4, "0");
}

/**
 * Numero candidatura progressivo per anno, con fallback casuale in caso di
 * collisioni concorrenti. Formato: WL-2026-0001 / TD-2026-0001.
 */
export async function nextApplicationNumber(kind: "whitelist" | "tender") {
  const year = new Date().getFullYear();
  const prefix = kind === "whitelist" ? "WL" : "TD";
  const startsWith = `${prefix}-${year}-`;

  for (let attempt = 0; attempt < 6; attempt++) {
    const count =
      kind === "whitelist"
        ? await prisma.whitelistApplication.count({
            where: { applicationNumber: { startsWith } },
          })
        : await prisma.tenderApplication.count({
            where: { applicationNumber: { startsWith } },
          });

    const candidate = `${startsWith}${pad(count + 1 + attempt)}`;
    const exists =
      kind === "whitelist"
        ? await prisma.whitelistApplication.findUnique({ where: { applicationNumber: candidate } })
        : await prisma.tenderApplication.findUnique({ where: { applicationNumber: candidate } });

    if (!exists) return candidate;
  }

  return `${prefix}-${year}-${randomBytes(2).toString("hex").toUpperCase()}`;
}

/** URL pubblico del profilo Steam a partire dallo SteamID64. */
export function steamProfileUrl(steamId: string | null | undefined) {
  if (!steamId || !/^\d{17}$/.test(steamId)) return null;
  return `https://steamcommunity.com/profiles/${steamId}`;
}

export async function nextAppointmentReference() {
  const year = new Date().getFullYear();
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = `AP-${year}-${randomBytes(3).toString("hex").toUpperCase()}`;
    const exists = await prisma.appointment.findUnique({ where: { reference: candidate } });
    if (!exists) return candidate;
  }
  return `AP-${year}-${Date.now().toString(36).toUpperCase()}`;
}
