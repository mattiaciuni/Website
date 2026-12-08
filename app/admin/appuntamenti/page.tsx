import { CalendarClock, Download, Search } from "lucide-react";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, humanStatus } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { AppointmentAdminCard } from "@/components/admin/appointment-controls";
import { AvailabilityToggle, BlockManager } from "@/components/admin/appointment-admin";
import { minuteToTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const STATUSES = ["PENDING", "CONFIRMED", "COMPLETED", "REJECTED", "CANCELLED"];

export default async function AdminAppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ service?: string; status?: string; q?: string }>;
}) {
  await requirePermission("appointments.view");
  const params = await searchParams;
  const service = ["EMS", "LSPD"].includes(params.service ?? "") ? params.service! : "";
  const status = STATUSES.includes(params.status ?? "") ? params.status! : "";
  const q = params.q?.trim() ?? "";

  const where = {
    ...(service ? { service } : {}),
    ...(status ? { status } : {}),
    ...(q
      ? {
          OR: [
            { reference: { contains: q } },
            { characterName: { contains: q } },
            { phone: { contains: q } },
            { user: { username: { contains: q } } },
          ],
        }
      : {}),
  };

  const [appointments, blocks, availability] = await Promise.all([
    prisma.appointment.findMany({
      where,
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      take: 100,
      include: { user: { select: { id: true } } },
    }),
    prisma.appointmentBlock.findMany({ orderBy: [{ date: "asc" }, { startMinute: "asc" }] }),
    prisma.appointmentAvailability.findMany({
      orderBy: [{ service: "asc" }, { weekday: "asc" }, { startMinute: "asc" }],
    }),
  ]);

  const pending = appointments.filter((appointment) => appointment.status === "PENDING");

  return (
    <div>
      <PageHeader
        eyebrow="Operatività"
        title="Appuntamenti EMS e LSPD"
        description="Conferma, completa o rifiuta gli appuntamenti. Gestisci disponibilità e blocchi orari."
        actions={
          <Link
            href={`/api/admin/export?type=appointments${status ? `&status=${status}` : ""}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            <Download className="h-4 w-4" /> Esporta CSV
          </Link>
        }
      />

      <form className="glass mb-5 flex flex-wrap items-end gap-3 rounded-2xl p-4">
        <label className="min-w-[180px] flex-1">
          <span className="label-base mb-1 block">Cerca</span>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              name="q"
              defaultValue={q}
              placeholder="Riferimento, nome, telefono…"
              className="h-9 w-full rounded-lg border border-white/[0.08] bg-white/[0.03] pl-9 pr-3 text-[12.5px] text-slate-200 placeholder:text-slate-600 focus:border-brand-500/40 focus:outline-none"
            />
          </div>
        </label>
        <label>
          <span className="label-base mb-1 block">Servizio</span>
          <select
            name="service"
            defaultValue={service}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti</option>
            <option value="EMS">EMS</option>
            <option value="LSPD">LSPD</option>
          </select>
        </label>
        <label>
          <span className="label-base mb-1 block">Stato</span>
          <select
            name="status"
            defaultValue={status}
            className="h-9 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-[12.5px] text-slate-200 focus:border-brand-500/40 focus:outline-none"
          >
            <option value="">Tutti</option>
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {humanStatus(value)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClass({ size: "sm" })}>
          Filtra
        </button>
      </form>

      <p className="mb-3 text-[12px] text-slate-500">
        {appointments.length} appuntamenti · {pending.length} in attesa di conferma
      </p>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div>
          {appointments.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nessun appuntamento"
              description="Non ci sono appuntamenti con i filtri selezionati."
            />
          ) : (
            <ul className="space-y-3">
              {appointments.map((appointment) => (
                <AppointmentAdminCard
                  key={appointment.id}
                  id={appointment.id}
                  service={appointment.service}
                  reference={appointment.reference}
                  characterName={appointment.characterName}
                  category={appointment.category}
                  date={formatDate(appointment.date)}
                  startTime={appointment.startTime}
                  endTime={appointment.endTime}
                  phone={appointment.phone}
                  reason={appointment.reason}
                  description={appointment.description}
                  status={appointment.status}
                  internalNotes={appointment.internalNotes}
                  userLink={`/admin/utenti/${appointment.user.id}`}
                />
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-5">
          <BlockManager
            blocks={blocks.map((block) => ({
              id: block.id,
              service: block.service,
              date: block.date,
              startTime: minuteToTime(block.startMinute),
              endTime: minuteToTime(block.endMinute),
              reason: block.reason,
            }))}
          />

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <CalendarClock className="h-4 w-4 text-brand-400" /> Disponibilità settimanale
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Fasce configurate nel database. Disattiva una fascia per sospenderla.
            </p>
            {availability.length === 0 ? (
              <p className="mt-3 text-[11.5px] text-slate-500">Nessuna fascia configurata.</p>
            ) : (
              <ul className="mt-3 space-y-1.5">
                {availability.map((slot) => (
                  <AvailabilityToggle
                    key={slot.id}
                    id={slot.id}
                    isActive={slot.isActive}
                    service={slot.service}
                    weekday={WEEKDAYS[slot.weekday] ?? `Giorno ${slot.weekday}`}
                    startTime={minuteToTime(slot.startMinute)}
                    endTime={minuteToTime(slot.endMinute)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
