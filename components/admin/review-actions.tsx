"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Loader2,
  MessageSquareWarning,
  Search,
  Send,
  UserCheck,
  XCircle,
} from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { reviewBackground, reviewTenderApplication, reviewWhitelist } from "@/app/actions/admin";

type Kind = "background" | "whitelist" | "tender";

const STATUS_ACTIONS: Record<
  Kind,
  { status: string; label: string; icon: typeof CheckCircle2; variant: "primary" | "secondary" | "ghost" | "danger"; confirm?: boolean }[]
> = {
  background: [
    { status: "IN_REVIEW", label: "Prendi in carico", icon: Search, variant: "secondary" },
    { status: "CHANGES_REQUESTED", label: "Richiedi modifiche", icon: MessageSquareWarning, variant: "secondary" },
    { status: "APPROVED", label: "Approva", icon: CheckCircle2, variant: "primary" },
    { status: "REJECTED", label: "Rifiuta", icon: XCircle, variant: "danger", confirm: true },
  ],
  whitelist: [
    { status: "IN_REVIEW", label: "Prendi in carico", icon: Search, variant: "secondary" },
    { status: "INTERVIEW", label: "Richiedi colloquio", icon: UserCheck, variant: "secondary" },
    { status: "CHANGES_REQUESTED", label: "Richiedi modifiche", icon: MessageSquareWarning, variant: "secondary" },
    { status: "APPROVED", label: "Approva", icon: CheckCircle2, variant: "primary" },
    { status: "REJECTED", label: "Rifiuta", icon: XCircle, variant: "danger", confirm: true },
  ],
  tender: [
    { status: "IN_REVIEW", label: "Prendi in carico", icon: Search, variant: "secondary" },
    { status: "INTERVIEW", label: "Richiedi colloquio", icon: UserCheck, variant: "secondary" },
    { status: "CHANGES_REQUESTED", label: "Richiedi modifiche", icon: MessageSquareWarning, variant: "secondary" },
    { status: "APPROVED", label: "Approva", icon: CheckCircle2, variant: "primary" },
    { status: "REJECTED", label: "Rifiuta", icon: XCircle, variant: "danger", confirm: true },
  ],
};

export function ReviewActions({
  kind,
  id,
  currentStatus,
  currentNotes,
  currentScore,
  maxScore,
}: {
  kind: Kind;
  id: string;
  currentStatus: string;
  currentNotes: string | null;
  currentScore?: number;
  maxScore?: number;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState(currentNotes ?? "");
  const [score, setScore] = useState(String(currentScore ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] = useState<string | null>(null);

  function submit(status: string, confirmMessage?: string) {
    if (confirmMessage && !window.confirm(confirmMessage)) return;
    setError(null);
    setSuccess(null);
    setPendingStatus(status);

    startTransition(async () => {
      try {
        const result =
          kind === "background"
            ? await reviewBackground({ id, status, notes })
            : kind === "whitelist"
              ? await reviewWhitelist({
                  id,
                  status,
                  notes,
                  score: Number.parseInt(score, 10),
                })
              : await reviewTenderApplication({ id, status, notes });

        if (!result.ok) {
          setError(result.error ?? "Operazione non riuscita.");
          return;
        }
        setSuccess("Stato aggiornato e utente notificato.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Operazione non riuscita.");
      } finally {
        setPendingStatus(null);
      }
    });
  }

  const [isPending, startTransition] = useTransition();

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="text-[14.5px] font-semibold text-white">Valutazione</h2>
      <p className="mt-0.5 text-[11.5px] text-slate-500">
        Stato attuale: <span className="font-medium text-slate-300">{currentStatus}</span>
      </p>

      <div className="mt-4 space-y-4">
        <Field label="Note per l'utente" htmlFor="review-notes" hint="Visibili nella dashboard dell'utente e inviate su Discord.">
          <Textarea
            id="review-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={4}
            maxLength={4000}
            placeholder="Scrivi un feedback chiaro e costruttivo…"
          />
        </Field>

        {kind === "whitelist" && (
          <Field
            label="Punteggio"
            htmlFor="review-score"
            hint={maxScore ? `Massimo ${maxScore} punti` : undefined}
          >
            <Input
              id="review-score"
              type="number"
              min={0}
              max={Math.max(maxScore ?? 100, 1)}
              value={score}
              onChange={(event) => setScore(event.target.value)}
            />
          </Field>
        )}

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        <div className="flex flex-wrap gap-2">
          {STATUS_ACTIONS[kind].map((action) => (
            <Button
              key={action.status}
              type="button"
              variant={action.variant}
              size="sm"
              disabled={isPending || currentStatus === action.label}
              onClick={() =>
                submit(
                  action.status,
                  action.confirm
                    ? "Confermi il rifiuto? L'utente riceverà la notifica."
                    : action.status === "CHANGES_REQUESTED"
                      ? "Inviare la richiesta di modifiche all'utente?"
                      : undefined
                )
              }
            >
              {pendingStatus === action.status ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <action.icon className="h-3.5 w-3.5" />
              )}
              {action.label}
            </Button>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-[10.5px] text-slate-600">
          <Send className="h-3 w-3" /> Ogni decisione invia una notifica in-app e un DM Discord
          all&apos;utente.
        </p>
      </div>
    </section>
  );
}
