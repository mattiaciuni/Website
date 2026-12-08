import "server-only";

import type { Prisma } from "@prisma/client";

type TenderLike = {
  status: string;
  isActive: boolean;
  opensAt: Date | null;
  closesAt: Date | null;
};

export function isTenderOpen(tender: TenderLike, now = new Date()) {
  if (!tender.isActive) return false;
  if (tender.status !== "OPEN") return false;
  if (tender.opensAt && tender.opensAt.getTime() > now.getTime()) return false;
  if (tender.closesAt && tender.closesAt.getTime() < now.getTime()) return false;
  return true;
}

export function openTenderWhere(now = new Date()): Prisma.TenderWhereInput {
  return {
    isActive: true,
    status: "OPEN",
    AND: [
      { OR: [{ opensAt: null }, { opensAt: { lte: now } }] },
      { OR: [{ closesAt: null }, { closesAt: { gte: now } }] },
    ],
  };
}

export function tenderAvailability(slots: number, approved: number) {
  const remaining = Math.max(0, slots - approved);
  return { remaining, full: remaining === 0 };
}

export const TENDER_CATEGORIES = ["Attività", "Fazioni", "Sanità", "Giustizia", "Staff", "Community"] as const;

export function tenderStatusLabel(status: string) {
  const map: Record<string, string> = {
    OPEN: "Aperto",
    CLOSED: "Chiuso",
    DRAFT: "Bozza",
    ARCHIVED: "Archiviato",
  };
  return map[status] ?? status;
}
