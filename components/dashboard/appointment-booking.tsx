"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Stethoscope,
  Shield,
  Send,
} from "lucide-react";
import { addDaysISO, cn, todayISO } from "@/lib/utils";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createAppointmentAction, fetchSlotsAction } from "@/app/actions/appointments";

type Slot = { startTime: string; endTime: string };

export function AppointmentBooking({
  services,
  categoriesByService,
  defaultName,
  defaultPhone,
}: {
  services: { key: string; name: string; full: string; description: string }[];
  categoriesByService: Record<string, string[]>;
  defaultName: string;
  defaultPhone: string;
}) {
  const router = useRouter();
  const [service, setService] = useState(services[0]?.key ?? "EMS");
  const [category, setCategory] = useState(categoriesByService[services[0]?.key ?? "EMS"]?.[0] ?? "");
  const [date, setDate] = useState(addDaysISO(1));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [selected, setSelected] = useState("");
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ reference: string; time: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const list = categoriesByService[service] ?? [];
    setCategory(list[0] ?? "");
  }, [service, categoriesByService]);

  useEffect(() => {
    let active = true;
    setLoadingSlots(true);
    setSlotsError(null);
    setSelected("");
    fetchSlotsAction(service, date)
      .then((result) => {
        if (!active) return;
        if (!result.ok) {
          setSlots([]);
          setSlotsError(result.error ?? "Impossibile caricare gli orari.");
          return;
        }
        setSlots(result.slots);
      })
      .catch(() => {
        if (active) setSlotsError("Impossibile caricare gli orari disponibili.");
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [service, date]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!selected) {
      setError("Seleziona uno slot disponibile.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const payload = {
      service,
      category,
      date,
      startTime: selected,
      characterName: String(formData.get("characterName") ?? ""),
      phone: String(formData.get("phone") ?? ""),
      reason: String(formData.get("reason") ?? ""),
      description: String(formData.get("description") ?? ""),
    };

    setSubmitting(true);
    try {
      const result = await createAppointmentAction(payload);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSuccess({
        reference: result.reference,
        time: `${result.startTime}–${result.endTime}`,
      });
      setSelected("");
      router.refresh();
      // ricarica gli slot per riflettere la prenotazione appena effettuata
      const refreshed = await fetchSlotsAction(service, date);
      if (refreshed.ok) setSlots(refreshed.slots);
    } catch {
      setError("Prenotazione non riuscita. Riprova tra poco.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="glass rounded-2xl p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
          <CalendarClock className="h-4.5 w-4.5" />
        </span>
        <div>
          <h2 className="text-[15px] font-semibold text-white">Prenota un appuntamento</h2>
          <p className="text-[11.5px] text-slate-500">Scegli servizio, giorno e orario disponibile.</p>
        </div>
      </div>

      {success && (
        <Alert tone="success" className="mt-4">
          <span className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Prenotazione inviata. Riferimento <strong className="font-mono">{success.reference}</strong> —{" "}
              {success.time}. Attendi la conferma dello staff.
            </span>
          </span>
        </Alert>
      )}
      {error && (
        <Alert tone="danger" className="mt-4">
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </span>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <div className="grid gap-2 sm:grid-cols-2">
          {services.map((item) => {
            const Icon = item.key === "EMS" ? Stethoscope : Shield;
            const active = service === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setService(item.key)}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3.5 text-left transition",
                  active
                    ? "border-brand-500/40 bg-brand-500/[0.08]"
                    : "border-white/[0.07] bg-white/[0.02] hover:border-white/15"
                )}
              >
                <span
                  className={cn(
                    "grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                    active ? "bg-brand-500/20 text-brand-300" : "bg-white/[0.04] text-slate-400"
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-white">{item.name}</span>
                  <span className="block text-[10.5px] uppercase tracking-wider text-slate-500">{item.full}</span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">{item.description}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tipo di appuntamento" htmlFor="category" required>
            <Select id="category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {(categoriesByService[service] ?? []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Data" htmlFor="date" required hint="Gli slot passati non sono prenotabili.">
            <Input
              id="date"
              type="date"
              min={todayISO()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </Field>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <p className="label-base mb-1">Orario disponibile</p>
            <span className="text-[10.5px] text-slate-500">
              {loadingSlots ? "Caricamento…" : `${slots.length} slot`}
            </span>
          </div>
          {loadingSlots ? (
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-5 text-[12px] text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-brand-400" /> Ricerca slot disponibili…
            </div>
          ) : slotsError ? (
            <Alert tone="danger">{slotsError}</Alert>
          ) : slots.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/10 px-4 py-6 text-center">
              <Clock className="mx-auto h-5 w-5 text-slate-600" />
              <p className="mt-2 text-[12.5px] font-medium text-slate-300">Nessuno slot disponibile</p>
              <p className="mt-1 text-[11.5px] text-slate-500">
                Prova un altro giorno o un altro servizio.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {slots.map((slot) => (
                <button
                  key={slot.startTime}
                  type="button"
                  onClick={() => setSelected(slot.startTime)}
                  className={cn(
                    "rounded-lg border px-2 py-2.5 text-center text-[12.5px] font-semibold transition",
                    selected === slot.startTime
                      ? "border-brand-500/60 bg-brand-500/15 text-white"
                      : "border-white/[0.08] bg-white/[0.02] text-slate-300 hover:border-brand-500/30 hover:text-white"
                  )}
                >
                  {slot.startTime}
                  <span className="mt-0.5 block text-[9.5px] font-normal text-slate-500">
                    fino alle {slot.endTime}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome del personaggio IC" htmlFor="characterName" required>
            <Input
              id="characterName"
              name="characterName"
              defaultValue={defaultName}
              placeholder="Nome e cognome IC"
              maxLength={120}
              required
            />
          </Field>
          <Field label="Telefono" htmlFor="phone" required>
            <Input
              id="phone"
              name="phone"
              defaultValue={defaultPhone}
              placeholder="+39 333 1234567"
              maxLength={20}
              required
            />
          </Field>
        </div>

        <Field label="Motivo dell'appuntamento" htmlFor="reason" required>
          <Input id="reason" name="reason" placeholder="Sintesi della richiesta" maxLength={200} required />
        </Field>
        <Field label="Descrizione" htmlFor="description">
          <Textarea
            id="description"
            name="description"
            rows={3}
            maxLength={2000}
            placeholder="Aggiungi dettagli utili allo staff…"
          />
        </Field>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <MapPin className="h-3.5 w-3.5" /> Appuntamento in città — orario da confermare
          </p>
          <Button type="submit" disabled={submitting || !selected}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Prenota
          </Button>
        </div>
      </form>
    </div>
  );
}
