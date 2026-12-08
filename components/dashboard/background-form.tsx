"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Send,
  ShieldCheck,
} from "lucide-react";
import {
  BACKGROUND_SECTIONS,
  type BackgroundSectionKey,
} from "@/lib/background-fields";
import type { BackgroundData } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { Alert, ProgressBar } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { saveBackgroundDraft, submitBackground } from "@/app/actions/background";

type SaveState = "idle" | "saving" | "saved" | "error";

export function BackgroundForm({
  initialData,
  locked,
  status,
  reviewNotes,
  version,
}: {
  initialData: BackgroundData;
  locked: boolean;
  status: string;
  reviewNotes: string | null;
  version: number;
}) {
  const router = useRouter();
  const [data, setData] = useState<BackgroundData>(initialData);
  const [step, setStep] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const changesRef = useRef(0);
  const savedChangesRef = useRef(0);

  const section = BACKGROUND_SECTIONS[step];

  const completeness = useMemo(() => {
    let filled = 0;
    let total = 0;
    for (const s of BACKGROUND_SECTIONS) {
      for (const field of s.fields) {
        total += 1;
        if ((data[s.key][field.key] ?? "").trim().length >= 2) filled += 1;
      }
    }
    return { filled, total, percent: Math.round((filled / total) * 100) };
  }, [data]);

  useEffect(() => {
    if (locked) return;
    if (changesRef.current === savedChangesRef.current) return;

    const stamp = changesRef.current;
    setSaveState("saving");
    const timer = setTimeout(async () => {
      try {
        const result = await saveBackgroundDraft(data);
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
    }, 1200);

    return () => clearTimeout(timer);
  }, [data, locked]);

  function updateField(sectionKey: BackgroundSectionKey, fieldKey: string, value: string) {
    if (locked) return;
    changesRef.current += 1;
    setData((prev) => ({
      ...prev,
      [sectionKey]: { ...prev[sectionKey], [fieldKey]: value },
    }));
  }

  async function handleManualSave() {
    setError(null);
    setSaveState("saving");
    const stamp = changesRef.current;
    const result = await saveBackgroundDraft(data);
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
    if (completeness.percent < 100) {
      setError(
        `Completa tutti i campi prima di inviare. Sei al ${completeness.percent}% (${completeness.filled}/${completeness.total}).`
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitBackground(data);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push("/dashboard/background?ok=1");
      router.refresh();
    } catch {
      setError("Invio non riuscito. Riprova tra poco.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">Avanzamento</p>
            <span className="text-[12px] font-semibold text-brand-300">{completeness.percent}%</span>
          </div>
          <ProgressBar value={completeness.percent} className="mt-2.5" tone={completeness.percent === 100 ? "success" : "brand"} />
          <p className="mt-1.5 text-[10.5px] text-slate-600">
            {completeness.filled} di {completeness.total} campi compilati
          </p>

          <div className="divider my-4" />

          <nav className="space-y-1">
            {BACKGROUND_SECTIONS.map((s, i) => {
              const filled = s.fields.filter((f) => (data[s.key][f.key] ?? "").trim().length >= 2).length;
              const done = filled === s.fields.length;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStep(i)}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] transition",
                    i === step
                      ? "bg-brand-500/10 text-white ring-1 ring-brand-500/25"
                      : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold",
                      done
                        ? "bg-emerald-500/20 text-emerald-300"
                        : i === step
                          ? "bg-brand-500/20 text-brand-300"
                          : "bg-white/[0.06] text-slate-500"
                    )}
                  >
                    {done ? <Check className="h-3 w-3" /> : i + 1}
                  </span>
                  <span className="flex-1 leading-snug">{s.title}</span>
                  <span className="text-[10px] text-slate-600">
                    {filled}/{s.fields.length}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="divider my-4" />
          <div className="space-y-1 text-[10.5px] text-slate-500">
            <p className="flex items-center justify-between">
              <span>Versione</span>
              <span className="font-medium text-slate-300">v{version}</span>
            </p>
            <p className="flex items-center justify-between">
              <span>Stato</span>
              <span className="font-medium text-slate-300">{status}</span>
            </p>
            {!locked && (
              <p className="mt-2 flex items-center gap-1.5 text-slate-600">
                {saveState === "saving" && <Loader2 className="h-3 w-3 animate-spin" />}
                {saveState === "saved" && <CheckCircle2 className="h-3 w-3 text-emerald-500" />}
                {saveState === "saved" && savedAt
                  ? `Salvato alle ${new Date(savedAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
                  : saveState === "saving"
                    ? "Salvataggio in corso…"
                    : "Salvataggio automatico attivo"}
              </p>
            )}
          </div>
        </div>
      </aside>

      <div className="min-w-0 space-y-5">
        {locked && (
          <Alert tone="info" title="Background in valutazione">
            Il background è stato inviato e non può essere modificato finché lo staff non completa la
            valutazione. {reviewNotes ? `Nota dello staff: ${reviewNotes}` : ""}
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand-400">
                Sezione {step + 1} di {BACKGROUND_SECTIONS.length}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-white">{section.title}</h2>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{section.description}</p>
            </div>
            <span className="grid h-10 w-10 place-items-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
              <ShieldCheck className="h-5 w-5" />
            </span>
          </div>

          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            {section.fields.map((field) => {
              const value = data[section.key][field.key] ?? "";
              return (
                <Field
                  key={field.key}
                  label={field.label}
                  htmlFor={`${section.key}-${field.key}`}
                  className={field.multiline ? "sm:col-span-2" : undefined}
                  hint={field.multiline ? `${value.length} caratteri` : undefined}
                >
                  {field.multiline ? (
                    <Textarea
                      id={`${section.key}-${field.key}`}
                      value={value}
                      onChange={(e) => updateField(section.key, field.key, e.target.value)}
                      placeholder={field.placeholder}
                      disabled={locked}
                      maxLength={4000}
                      rows={4}
                    />
                  ) : (
                    <Input
                      id={`${section.key}-${field.key}`}
                      value={value}
                      onChange={(e) => updateField(section.key, field.key, e.target.value)}
                      placeholder={field.placeholder}
                      disabled={locked}
                      maxLength={160}
                      autoComplete="off"
                    />
                  )}
                </Field>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              disabled={step === 0}
            >
              <ArrowLeft className="h-4 w-4" /> Indietro
            </Button>
            <div className="flex flex-wrap gap-2">
              {!locked && (
                <Button type="button" variant="secondary" onClick={handleManualSave} disabled={saveState === "saving"}>
                  {saveState === "saving" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  Salva bozza
                </Button>
              )}
              {step < BACKGROUND_SECTIONS.length - 1 ? (
                <Button type="button" onClick={() => setStep((s) => Math.min(BACKGROUND_SECTIONS.length - 1, s + 1))}>
                  Avanti <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                !locked && (
                  <Button type="button" onClick={handleSubmit} disabled={submitting}>
                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Invia background
                  </Button>
                )
              )}
            </div>
          </div>
        </section>

        <p className="text-center text-[11px] leading-relaxed text-slate-600">
          Le bozze vengono salvate automaticamente ogni volta che modifichi un campo. Puoi chiudere
          la pagina e riprendere più tardi.
        </p>
      </div>
    </div>
  );
}
