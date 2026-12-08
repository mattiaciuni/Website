"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eraser, Loader2, LogOut, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { purgeExpiredSessions, purgeNotificationLogs } from "@/app/actions/admin-system";

export function MaintenanceActions() {
  const router = useRouter();
  const [days, setDays] = useState("90");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function cleanupSessions() {
    if (!window.confirm("Eliminare tutte le sessioni scadute? Gli utenti con sessioni valide resteranno collegati.")) {
      return;
    }
    setError(null);
    setNotice(null);
    setPending("sessions");
    startTransition(async () => {
      try {
        const result = await purgeExpiredSessions();
        setNotice(`Sessioni scadute rimosse: ${result.removed}.`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setPending(null);
      }
    });
  }

  function cleanupLogs() {
    const value = Number.parseInt(days, 10);
    if (!Number.isFinite(value) || value < 7) {
      setError("Indica un numero di giorni pari almeno a 7.");
      return;
    }
    if (!window.confirm(`Eliminare i log di notifica più vecchi di ${value} giorni?`)) return;
    setError(null);
    setNotice(null);
    setPending("logs");
    startTransition(async () => {
      try {
        const result = await purgeNotificationLogs({ olderThanDays: value });
        setNotice(`Log di notifica rimossi: ${result.removed} (più vecchi di ${result.days} giorni).`);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setPending(null);
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
        <Eraser className="h-4 w-4 text-brand-400" /> Manutenzione
      </h2>
      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
        Operazioni di pulizia sicure: agiscono solo su dati scaduti o superati. Ogni operazione è
        registrata nel registro operazioni.
      </p>

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-3">
          {notice}
        </Alert>
      )}

      <div className="mt-4 space-y-4">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
          <p className="text-[12px] font-medium text-slate-200">Sessioni scadute</p>
          <p className="mt-0.5 text-[10.5px] text-slate-500">
            Rimuove dal database le sessioni con scadenza superata.
          </p>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-2"
            disabled={isPending}
            onClick={cleanupSessions}
          >
            {pending === "sessions" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            Pulisci sessioni
          </Button>
        </div>

        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
          <p className="text-[12px] font-medium text-slate-200">Log notifiche</p>
          <p className="mt-0.5 text-[10.5px] text-slate-500">
            Elimina le voci del log Discord più vecchie del numero di giorni indicato (minimo 7).
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Field label="Giorni" htmlFor="log-days" className="w-28">
              <Input
                id="log-days"
                type="number"
                min={7}
                max={365}
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </Field>
            <Button type="button" size="sm" variant="danger" disabled={isPending} onClick={cleanupLogs}>
              {pending === "logs" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Elimina log vecchi
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
