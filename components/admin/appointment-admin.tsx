"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, Loader2, Plus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import {
  createAppointmentBlock,
  deleteAppointmentBlock,
  updateAppointmentAvailability,
} from "@/app/actions/admin";

export function BlockManager({
  blocks,
}: {
  blocks: { id: string; service: string; date: string; startTime: string; endTime: string; reason: string | null }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(formData: FormData) {
    setError(null);
    const payload = {
      service: String(formData.get("service") ?? "EMS"),
      date: String(formData.get("date") ?? ""),
      startTime: String(formData.get("startTime") ?? ""),
      endTime: String(formData.get("endTime") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    };
    startTransition(async () => {
      try {
        const result = await createAppointmentBlock(payload);
        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      }
    });
  }

  function remove(id: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteAppointmentBlock(id);
        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
        <CalendarOff className="h-4 w-4 text-brand-400" /> Blocchi orari
      </h2>
      <p className="mt-0.5 text-[11px] text-slate-500">
        Blocca fasce specifiche (es. riunioni staff). Gli utenti non potranno prenotarle.
      </p>

      <form action={submit} className="mt-3 grid gap-2 sm:grid-cols-2">
        <Field label="Servizio" htmlFor="block-service">
          <Select id="block-service" name="service" defaultValue="EMS">
            <option value="EMS">EMS</option>
            <option value="LSPD">LSPD</option>
          </Select>
        </Field>
        <Field label="Data" htmlFor="block-date">
          <Input id="block-date" name="date" type="date" required />
        </Field>
        <Field label="Dalle" htmlFor="block-start">
          <Input id="block-start" name="startTime" type="time" required />
        </Field>
        <Field label="Alle" htmlFor="block-end">
          <Input id="block-end" name="endTime" type="time" required />
        </Field>
        <Field label="Motivo" htmlFor="block-reason" className="sm:col-span-2">
          <Input id="block-reason" name="reason" placeholder="Facoltativo" maxLength={300} />
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Aggiungi blocco
          </Button>
        </div>
      </form>

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}

      {blocks.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {blocks.map((block) => (
            <li
              key={block.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px]"
            >
              <span className="text-slate-300">
                <span className="font-semibold text-slate-200">{block.service}</span> · {block.date} ·{" "}
                {block.startTime}–{block.endTime}
                {block.reason ? ` · ${block.reason}` : ""}
              </span>
              <button
                type="button"
                onClick={() => remove(block.id)}
                disabled={isPending}
                className="text-slate-600 transition hover:text-red-400"
                title="Elimina blocco"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AvailabilityToggle({
  id,
  isActive,
  service,
  weekday,
  startTime,
  endTime,
}: {
  id: string;
  isActive: boolean;
  service: string;
  weekday: string;
  startTime: string;
  endTime: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  return (
    <li className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[11.5px]">
      <span className="text-slate-300">
        <span className="font-semibold text-slate-200">{service}</span> · {weekday} · {startTime}–{endTime}
      </span>
      <button
        type="button"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            await updateAppointmentAvailability({ id, isActive: !isActive });
            router.refresh();
          })
        }
        className={
          isActive
            ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
            : "rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-slate-400"
        }
      >
        {isActive ? "attiva" : "disattivata"}
      </button>
    </li>
  );
}
