import "server-only";

import { prisma } from "@/lib/db";
import { minuteToTime, timeToMinute } from "@/lib/utils";

export type Slot = { startTime: string; endTime: string; startMinute: number; endMinute: number };

export function isValidDateISO(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T12:00:00`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function weekdayOf(dateISO: string) {
  return new Date(`${dateISO}T12:00:00`).getDay();
}

/**
 * Slot prenotabili per servizio e data: incrocia disponibilità settimanale,
 * blocchi manuali e appuntamenti già attivi. Esclude il passato.
 */
export async function getAvailableSlots(
  service: string,
  dateISO: string,
  options: { excludeAppointmentId?: string; includePast?: boolean } = {}
): Promise<Slot[]> {
  if (!isValidDateISO(dateISO)) return [];

  const now = new Date();
  const todayISO = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  if (!options.includePast && dateISO < todayISO) return [];

  const weekday = weekdayOf(dateISO);
  const availability = await prisma.appointmentAvailability.findMany({
    where: { service, weekday, isActive: true },
    orderBy: { startMinute: "asc" },
  });
  if (availability.length === 0) return [];

  const [blocks, booked] = await Promise.all([
    prisma.appointmentBlock.findMany({ where: { service, date: dateISO } }),
    prisma.appointment.findMany({
      where: {
        service,
        date: dateISO,
        status: { in: ["PENDING", "CONFIRMED"] },
        ...(options.excludeAppointmentId ? { id: { not: options.excludeAppointmentId } } : {}),
      },
      select: { startTime: true, endTime: true },
    }),
  ]);

  const bookedRanges = booked.map((b) => ({
    start: timeToMinute(b.startTime),
    end: timeToMinute(b.endTime),
  }));
  const blockRanges = blocks.map((b) => ({ start: b.startMinute, end: b.endMinute }));

  const overlap = (aStart: number, aEnd: number, ranges: { start: number; end: number }[]) =>
    ranges.some((r) => aStart < r.end && aEnd > r.start);

  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const slots: Slot[] = [];

  for (const window of availability) {
    for (let start = window.startMinute; start + window.slotMinutes <= window.endMinute; start += window.slotMinutes) {
      const end = start + window.slotMinutes;
      if (!options.includePast && dateISO === todayISO && start <= nowMinute + 15) continue;
      if (overlap(start, end, bookedRanges)) continue;
      if (overlap(start, end, blockRanges)) continue;
      slots.push({
        startTime: minuteToTime(start),
        endTime: minuteToTime(end),
        startMinute: start,
        endMinute: end,
      });
    }
  }

  return slots;
}

export function appointmentCategories(service: string) {
  if (service === "EMS") {
    return [
      "Visita medica",
      "Certificato medico",
      "Controllo sanitario",
      "Colloquio con un medico",
      "Altre richieste",
    ];
  }
  if (service === "LSPD") {
    return [
      "Denuncia",
      "Richiesta informazioni",
      "Appuntamento con un agente",
      "Richiesta colloquio",
      "Altre richieste",
    ];
  }
  return [];
}

export const SERVICES = [
  {
    key: "EMS",
    name: "EMS",
    full: "Emergency Medical Services",
    description: "Visite, certificati e controlli sanitari con il personale medico cittadino.",
  },
  {
    key: "LSPD",
    name: "LSPD",
    full: "Los Santos Police Department",
    description: "Denunce, informazioni e colloqui con gli agenti del dipartimento.",
  },
] as const;
