"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Save,
  Send,
  ShieldCheck,
} from "lucide-react";
import type { WhitelistApplication, WhitelistAnswer, WhitelistQuestion } from "@prisma/client";
import { cn, formatDate, humanStatus, statusTone } from "@/lib/utils";
import { Alert, Badge, ProgressBar } from "@/components/ui/layout";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox, Field, FormGrid, Input, Textarea } from "@/components/ui/form";
import { saveWhitelistDraft, submitWhitelist } from "@/app/actions/whitelist";

type PopulatedApplication = WhitelistApplication & { answers: WhitelistAnswer[] };

const BASE_FIELDS = [
  "icName", "icSurname", "oocName", "realAge", "characterAge", "steamHex", "steamId",
  "fivemHours", "rpExperience", "previousServers", "playedRoles", "motivation",
  "weeklyAvailability", "notes",
] as const;

const REQUIRED_BASE = [
  "icName", "icSurname", "oocName", "realAge", "characterAge", "steamHex", "fivemHours",
  "rpExperience", "playedRoles", "motivation", "weeklyAvailability",
] as const;

export function WhitelistForm({
  questions,
  application,
  regulation,
  initialBase,
  canSubmit,
  blockers,
}: {
  questions: WhitelistQuestion[];
  application: PopulatedApplication | null;
  regulation: { id: string; version: string; title: string } | null;
  initialBase: Record<string, string>;
  canSubmit: boolean;
  blockers: string[];
}) {
  const router = useRouter();
  const locked = Boolean(
    application && ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"].includes(application.status)
  );

  const [base, setBase] = useState<Record<string, string>>(initialBase);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const q of questions) {
      const found = application?.answers.find((a) => a.questionId === q.id);
      map[q.id] = found?.answer ?? "";
    }
    return map;
  });
  const [acceptRules, setAcceptRules] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const changesRef = useRef(0);
  const savedChangesRef = useRef(0);
  const firstRender = useRef(true);

  const answered = questions.filter((q) => (answers[q.id] ?? "").trim().length >= 10).length;
  const baseFilled = REQUIRED_BASE.filter((key) => (base[key] ?? "").trim().length > 0).length;
  const percent = Math.round(
    ((baseFilled + answered) / (REQUIRED_BASE.length + Math.max(questions.length, 1))) * 100
  );

  useEffect(() => {
    if (locked) return;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (changesRef.current === savedChangesRef.current) return;

    const stamp = changesRef.current;
    setSaveState("saving");
    const timer = setTimeout(async () => {
      try {
        const result = await saveWhitelistDraft({
          base: { ...base, acceptRules: acceptRules ? "on" : "" },
          answers,
        });
        if (!result.ok) {
          setSaveState("error");
          setError(result.error ?? "Salvataggio non riuscito.");
          return;
        }
        savedChangesRef.current = stamp;
        setSavedAt(result.savedAt);
        setSaveState(changesRef.current === stamp ? "saved" : "saving");
      } catch {
        setSaveState("error");
        setError("Salvataggio automatico non riuscito. Verifica la connessione.");
      }
    }, 1300);

    return () => clearTimeout(timer);
  }, [base, answers, acceptRules, locked]);

  function updateBase(key: string, value: string) {
    if (locked) return;
    changesRef.current += 1;
    setBase((prev) => ({ ...prev, [key]: value }));
  }

  function updateAnswer(id: string, value: string) {
    if (locked) return;
    changesRef.current += 1;
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  async function handleManualSave() {
    setError(null);
    setSaveState("saving");
    const stamp = changesRef.current;
    const result = await saveWhitelistDraft({ base, answers });
    if (!result.ok) {
      setSaveState("error");
      setError(result.error ?? "Salvataggio non riuscito.");
      return;
    }
    savedChangesRef.current = stamp;
    setSavedAt(result.savedAt);
    setSaveState("saved");
  }

  async function handleSubmit() {
    setError(null);
    if (!canSubmit) {
      setError(blockers[0] ?? "Non puoi ancora inviare la whitelist.");
      return;
    }
    if (!acceptRules) {
      setError("Devi accettare il regolamento per inviare la whitelist.");
      return;
    }
    if (baseFilled < REQUIRED_BASE.length) {
      setError("Completa tutti i dati obbligatori prima di inviare.");
      return;
    }
    if (answered < questions.length) {
      setError(`Rispondi a tutte le ${questions.length} domande (minimo 10 caratteri ciascuna).`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitWhitelist({
        base: { ...base, acceptRules: "on" },
        answers,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/dashboard/whitelist?ok=1");
      router.refresh();
    } catch {
      setError("Invio non riuscito. Riprova tra poco.");
    } finally {
      setSubmitting(false);
    }
  }

  if (locked && application) {
    return (
      <div className="space-y-5">
        <div className="glass rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-300">
                <ClipboardCheck className="h-5 w-5" />
              </span>
              <div>
                <p className="text-[14px] font-semibold text-white">{application.applicationNumber}</p>
                <p className="text-[12px] text-slate-500">
                  Inviata {formatDate(application.submittedAt ?? application.createdAt, true)}
                </p>
              </div>
            </div>
            <Badge tone={statusTone(application.status)} dot>
              {humanStatus(application.status)}
            </Badge>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Punteggio automatico</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {application.score}/{application.maxScore || questions.length}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Personaggio</p>
              <p className="mt-1 text-[13px] font-semibold text-white">
                {application.icName} {application.icSurname}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Steam Hex</p>
              <p className="mt-1 truncate font-mono text-[11.5px] text-slate-300">{application.steamHex || "—"}</p>
            </div>
          </div>
          {application.reviewNotes && (
            <Alert tone={application.status === "REJECTED" ? "danger" : "info"} className="mt-4">
              <span className="font-medium">Nota dello staff: </span>
              {application.reviewNotes}
            </Alert>
          )}
        </div>

        <section className="glass rounded-2xl p-5 sm:p-6">
          <h2 className="text-[15px] font-semibold text-white">Risposte inviate</h2>
          <div className="mt-4 space-y-3">
            {questions.map((q, i) => (
              <div key={q.id} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                <p className="text-[12.5px] font-semibold text-slate-200">
                  {i + 1}. {q.question}
                </p>
                <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-400">
                  {application.answers.find((a) => a.questionId === q.id)?.answer || "—"}
                </p>
              </div>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
          <p className="text-[12.5px] text-slate-400">
            La candidatura è in valutazione. Riceverai una notifica quando lo staff deciderà.
          </p>
          <Link href="/dashboard/notifiche" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Vai alle notifiche
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="min-w-[180px] flex-1">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Compilazione
            </p>
            <span className="text-[12px] font-semibold text-brand-300">{percent}%</span>
          </div>
          <ProgressBar value={percent} className="mt-2" tone={percent === 100 ? "success" : "brand"} />
        </div>
        <div className="flex items-center gap-2 text-[11.5px] text-slate-500">
          {saveState === "saving" && <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-400" />}
          {saveState === "saved" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
          {saveState === "saving"
            ? "Salvataggio…"
            : saveState === "saved" && savedAt
              ? `Bozza salvata alle ${new Date(savedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
              : "Salvataggio automatico"}
          <Button type="button" variant="secondary" size="sm" onClick={handleManualSave}>
            <Save className="h-3.5 w-3.5" /> Salva
          </Button>
        </div>
      </div>

      {blockers.length > 0 && (
        <Alert tone="warning" title="Prima di inviare">
          <ul className="mt-1 list-inside list-disc space-y-1">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </Alert>
      )}
      {error && (
        <Alert tone="danger">
          <span className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </span>
        </Alert>
      )}

      <section className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-brand-300">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-[14.5px] font-semibold text-white">Dati del personaggio e OOC</h2>
            <p className="text-[11.5px] text-slate-500">Informazioni IC del personaggio e dati OOC del giocatore.</p>
          </div>
        </div>
        <div className="mt-5 space-y-4">
          <FormGrid>
            <Field label="Nome IC" htmlFor="icName" required>
              <Input id="icName" value={base.icName ?? ""} onChange={(e) => updateBase("icName", e.target.value)} placeholder="Nome del personaggio" maxLength={80} />
            </Field>
            <Field label="Cognome IC" htmlFor="icSurname" required>
              <Input id="icSurname" value={base.icSurname ?? ""} onChange={(e) => updateBase("icSurname", e.target.value)} placeholder="Cognome del personaggio" maxLength={80} />
            </Field>
            <Field label="Nome e cognome OOC" htmlFor="oocName" required>
              <Input id="oocName" value={base.oocName ?? ""} onChange={(e) => updateBase("oocName", e.target.value)} placeholder="Il tuo nome reale" maxLength={120} />
            </Field>
            <Field label="Età reale" htmlFor="realAge" required>
              <Input id="realAge" type="number" min={14} max={99} value={base.realAge ?? ""} onChange={(e) => updateBase("realAge", e.target.value)} />
            </Field>
            <Field label="Età del personaggio" htmlFor="characterAge" required>
              <Input id="characterAge" type="number" min={16} max={99} value={base.characterAge ?? ""} onChange={(e) => updateBase("characterAge", e.target.value)} />
            </Field>
            <Field label="Disponibilità settimanale" htmlFor="weeklyAvailability" required hint="Es. 20 ore, sera e weekend">
              <Input id="weeklyAvailability" value={base.weeklyAvailability ?? ""} onChange={(e) => updateBase("weeklyAvailability", e.target.value)} maxLength={300} />
            </Field>
          </FormGrid>
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-[14.5px] font-semibold text-white">Dati di gioco</h2>
        <div className="mt-4 space-y-4">
          <FormGrid>
            <Field label="Steam Hex" htmlFor="steamHex" required hint="Obbligatorio, es. 110000112345678">
              <Input id="steamHex" value={base.steamHex ?? ""} onChange={(e) => updateBase("steamHex", e.target.value)} placeholder="110000112345678" className="font-mono text-[12.5px]" maxLength={30} />
            </Field>
            <Field label="Steam ID" htmlFor="steamId" hint="Facoltativo, 17 cifre">
              <Input id="steamId" value={base.steamId ?? ""} onChange={(e) => updateBase("steamId", e.target.value)} placeholder="7656119…" className="font-mono text-[12.5px]" maxLength={30} />
            </Field>
            <Field label="Ore totali su FiveM" htmlFor="fivemHours" required>
              <Input id="fivemHours" type="number" min={0} max={100000} value={base.fivemHours ?? ""} onChange={(e) => updateBase("fivemHours", e.target.value)} />
            </Field>
          </FormGrid>
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-[14.5px] font-semibold text-white">Esperienza</h2>
        <div className="mt-4 space-y-4">
          <Field label="Esperienza Roleplay" htmlFor="rpExperience" required hint="Descrivi il tuo percorso nel roleplay (min. 20 caratteri).">
            <Textarea id="rpExperience" value={base.rpExperience ?? ""} onChange={(e) => updateBase("rpExperience", e.target.value)} rows={4} maxLength={2000} />
          </Field>
          <Field label="Server RP precedenti" htmlFor="previousServers">
            <Textarea id="previousServers" value={base.previousServers ?? ""} onChange={(e) => updateBase("previousServers", e.target.value)} rows={3} maxLength={1500} />
          </Field>
          <Field label="Ruoli interpretati" htmlFor="playedRoles" required>
            <Textarea id="playedRoles" value={base.playedRoles ?? ""} onChange={(e) => updateBase("playedRoles", e.target.value)} rows={3} maxLength={1200} />
          </Field>
          <Field label="Motivazione" htmlFor="motivation" required hint="Perché vuoi entrare a Riverside RP? (min. 30 caratteri)">
            <Textarea id="motivation" value={base.motivation ?? ""} onChange={(e) => updateBase("motivation", e.target.value)} rows={4} maxLength={2500} />
          </Field>
          <Field label="Note aggiuntive" htmlFor="notes">
            <Textarea id="notes" value={base.notes ?? ""} onChange={(e) => updateBase("notes", e.target.value)} rows={3} maxLength={1500} />
          </Field>
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14.5px] font-semibold text-white">Questionario whitelist</h2>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Rispondi in modo completo. Le risposte vengono valutate dallo staff.
            </p>
          </div>
          <Badge tone={answered === questions.length ? "success" : "warning"}>
            {answered}/{questions.length} risposte
          </Badge>
        </div>
        <div className="mt-5 space-y-5">
          {questions.map((q, i) => {
            const value = answers[q.id] ?? "";
            return (
              <div key={q.id}>
                <Field
                  label={`${i + 1}. ${q.question}`}
                  htmlFor={`q-${q.id}`}
                  hint={q.helpText ?? undefined}
                >
                  <Textarea
                    id={`q-${q.id}`}
                    value={value}
                    onChange={(e) => updateAnswer(q.id, e.target.value)}
                    rows={4}
                    maxLength={8000}
                    placeholder="Scrivi la tua risposta…"
                  />
                </Field>
                <p
                  className={cn(
                    "mt-1 text-right text-[10.5px]",
                    value.trim().length >= 10 ? "text-slate-600" : "text-amber-400"
                  )}
                >
                  {value.trim().length} caratteri
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-[14.5px] font-semibold text-white">Regolamento e invio</h2>
        <div className="mt-4 space-y-4">
          {regulation ? (
            <Checkbox
              checked={acceptRules}
              onChange={(e) => {
                changesRef.current += 1;
                setAcceptRules(e.target.checked);
              }}
              label={
                <>
                  Accetto il regolamento ufficiale{" "}
                  <Link href="/regolamento" target="_blank" className="font-medium text-brand-400 underline underline-offset-2">
                    versione {regulation.version}
                  </Link>
                </>
              }
              description="L'accettazione viene registrata con data, versione e account."
            />
          ) : (
            <Alert tone="danger">Il regolamento non è ancora pubblicato: non è possibile inviare la whitelist.</Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
            <p className="max-w-md text-[11.5px] leading-relaxed text-slate-500">
              Dopo l&apos;invio non potrai modificare la candidatura finché lo staff non conclude la
              valutazione. Controlla bene i dati prima di procedere.
            </p>
            <Button type="button" onClick={handleSubmit} disabled={submitting || !canSubmit}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Invia whitelist
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
