"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Alert, Badge } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { reviewAppointment } from "@/app/actions/admin";

export function AppointmentAdminCard({
  id,
  service,
  reference,
  characterName,
  category,
  date,
  startTime,
  endTime,
  phone,
  reason,
  description,
  status,
  internalNotes,
  userLink,
}: {
  id: string;
  service: string;
  reference: string;
  characterName: string;
  category: string;
  date: string;
  startTime: string;
  endTime: string;
  phone: string;
  reason: string;
  description: string | null;
  status: string;
  internalNotes: string | null;
  userLink: string;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(internalNotes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function update(nextStatus: string) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await reviewAppointment({ id, status: nextStatus, notes });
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
    <li className="glass rounded-2xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={service === "EMS" ? "success" : "brand"}>{service}</Badge>
            <Badge tone="neutral">{category}</Badge>
            <Badge
              tone={
                status === "CONFIRMED"
                  ? "success"
                  : ["REJECTED", "CANCELLED"].includes(status)
                    ? "danger"
                    : status === "PENDING"
                      ? "warning"
                      : "neutral"
              }
            >
              {status}
            </Badge>
          </div>
          <p className="mt-2 text-[13.5px] font-semibold text-white">{characterName}</p>
          <p className="text-[11.5px] text-slate-500">
            {date} · {startTime}–{endTime} · <span className="font-mono">{reference}</span>
          </p>
          <p className="mt-1 text-[12px] text-slate-300">{reason}</p>
          {description && <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{description}</p>}
          <p className="mt-1 text-[11px] text-slate-500">Telefono: {phone}</p>
        </div>
        <a href={userLink} className="text-[11.5px] font-medium text-brand-400 hover:text-brand-300">
          Scheda utente
        </a>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Nota interna…"
          className="h-8 min-w-[180px] flex-1 text-[11.5px]"
          maxLength={1000}
        />
        {status === "PENDING" && (
          <Button type="button" size="sm" disabled={isPending} onClick={() => update("CONFIRMED")}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            Conferma
          </Button>
        )}
        {status === "CONFIRMED" && (
          <Button type="button" size="sm" variant="secondary" disabled={isPending} onClick={() => update("COMPLETED")}>
            Completa
          </Button>
        )}
        {!["REJECTED", "CANCELLED", "COMPLETED"].includes(status) && (
          <Button type="button" size="sm" variant="danger" disabled={isPending} onClick={() => update("REJECTED")}>
            <XCircle className="h-3.5 w-3.5" /> Rifiuta
          </Button>
        )}
      </div>

      {error && (
        <Alert tone="danger" className="mt-2 py-1.5">
          {error}
        </Alert>
      )}
    </li>
  );
}
