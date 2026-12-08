import Link from "next/link";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Info,
  Stethoscope,
  Shield,
  XCircle,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { appointmentCategories, SERVICES } from "@/lib/appointments";
import { formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { AppointmentBooking } from "@/components/dashboard/appointment-booking";
import { cancelAppointmentFormAction } from "@/app/actions/appointments";

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ annullato?: string; errore?: string }>;
}) {
  const params = await searchParams;
  const user = await requireUser("/dashboard/appuntamenti");

  const appointments = await prisma.appointment.findMany({
    where: { userId: user.id },
    orderBy: [{ date: "desc" }, { startTime: "desc" }],
  });

  const upcoming = appointments
    .filter((a) => ["PENDING", "CONFIRMED"].includes(a.status))
    .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  const history = appointments.filter((a) => !["PENDING", "CONFIRMED"].includes(a.status));

  const categoriesByService = Object.fromEntries(
    SERVICES.map((s) => [s.key, appointmentCategories(s.key)])
  );

  const defaultName =
    [user.globalName, user.username].filter(Boolean).join(" ") || user.username;

  return (
    <div>
      <PageHeader
        eyebrow="Area personale"
        title="Appuntamenti EMS e LSPD"
        description="Prenota un incontro con i servizi cittadini. Gli orari disponibili vengono calcolati in tempo reale."
        crumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Appuntamenti" }]}
        actions={
          <Link href="/dashboard/notifiche" className={buttonClass({ variant: "secondary", size: "sm" })}>
            <CalendarClock className="h-4 w-4" /> Notifiche
          </Link>
        }
      />

      {params.annullato && (
        <Alert tone="success" className="mb-5">
          Appuntamento annullato correttamente.
        </Alert>
      )}
      {params.errore && (
        <Alert tone="danger" className="mb-5">
          Impossibile annullare l&apos;appuntamento: potrebbe essere già stato gestito dallo staff.
        </Alert>
      )}
      {user.verificationStatus !== "VERIFIED" && (
        <Alert tone="warning" className="mb-5">
          Per prenotare un appuntamento devi completare la verifica Discord.{" "}
          <Link href="/dashboard" className="font-medium underline underline-offset-2">
            Vai alla verifica
          </Link>
          .
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <AppointmentBooking
            services={SERVICES.map((s) => ({
              key: s.key,
              name: s.name,
              full: s.full,
              description: s.description,
            }))}
            categoriesByService={categoriesByService}
            defaultName={defaultName}
            defaultPhone={user.phone ?? ""}
          />

          <section className="glass rounded-2xl p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-[14.5px] font-semibold text-white">
              <Clock className="h-4 w-4 text-brand-400" /> Appuntamenti in programma
            </h2>
            {upcoming.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-white/10 px-4 py-6 text-center text-[12.5px] text-slate-500">
                Nessun appuntamento in programma.
              </p>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {upcoming.map((appointment) => {
                  const Icon = appointment.service === "EMS" ? Stethoscope : Shield;
                  return (
                    <li
                      key={appointment.id}
                      className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-brand-300">
                            <Icon className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-[13px] font-semibold text-white">{appointment.category}</p>
                            <p className="mt-0.5 text-[11.5px] text-slate-500">
                              {appointment.service} ·{" "}
                              <span className="font-mono">{appointment.reference}</span>
                            </p>
                            <p className="mt-1 text-[12px] text-slate-300">
                              {formatDate(appointment.date)} · {appointment.startTime}–{appointment.endTime}
                            </p>
                          </div>
                        </div>
                        <Badge tone={statusTone(appointment.status)} dot>
                          {humanStatus(appointment.status)}
                        </Badge>
                      </div>
                      <p className="mt-2.5 text-[12px] leading-relaxed text-slate-400">
                        {appointment.reason}
                      </p>
                      <form action={cancelAppointmentFormAction} className="mt-3">
                        <input type="hidden" name="id" value={appointment.id} />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/[0.07] px-2.5 py-1.5 text-[11.5px] font-medium text-red-300 transition hover:bg-red-500/[0.12]"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Annulla appuntamento
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <Info className="h-4 w-4 text-brand-400" /> Come funziona
            </h2>
            <ol className="mt-3 space-y-2.5 text-[12px] leading-relaxed text-slate-400">
              {[
                "Scegli il servizio (EMS o LSPD) e il tipo di appuntamento.",
                "Seleziona un giorno: gli slot liberi vengono calcolati automaticamente.",
                "Compila i dati IC e invia la richiesta.",
                "Ricevi la conferma dallo staff tramite notifica e Discord.",
              ].map((step, index) => (
                <li key={step} className="flex gap-2.5">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-500/15 text-[10px] font-bold text-brand-300">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>
          </section>

          <section className="glass rounded-2xl p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Storico
            </h2>
            {history.length === 0 ? (
              <p className="mt-3 text-[12px] text-slate-500">Nessun appuntamento concluso.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.slice(0, 8).map((appointment) => (
                  <li
                    key={appointment.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] text-slate-300">{appointment.category}</p>
                      <p className="text-[10.5px] text-slate-600">
                        {formatDate(appointment.date)} · {appointment.startTime}
                      </p>
                    </div>
                    <Badge tone={statusTone(appointment.status)}>{humanStatus(appointment.status)}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {appointments.length === 0 && (
        <div className="mt-6">
          <EmptyState
            icon={CalendarClock}
            title="Nessun appuntamento"
            description="Quando prenoterai un appuntamento, lo troverai qui con il riferimento e lo stato aggiornato."
          />
        </div>
      )}
    </div>
  );
}
