"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Paperclip,
  Save,
  Send,
  ShieldCheck,
} from "lucide-react";
import type { TenderAnswer, TenderApplication, TenderQuestion } from "@prisma/client";
import { cn, formatDate, humanStatus, parseJson, statusTone } from "@/lib/utils";
import { Alert, Badge } from "@/components/ui/layout";
import { Button, buttonClass } from "@/components/ui/button";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { UploadField, type UploadedFile } from "@/components/ui/upload-field";
import { saveTenderDraft, submitTender } from "@/app/actions/tender";

type PopulatedApplication = TenderApplication & { answers: TenderAnswer[] };

const REQUIRED_BASE = [
  "icName", "icSurname", "oocName", "steamHex", "age", "rpHours", "previousExperience",
  "availability", "motivation", "skills",
] as const;

export function TenderForm({
  tender,
  questions,
  application,
  initialBase,
  canSubmit,
  blockers,
}: {
  tender: { id: string; name: string; slug: string; category: string };
  questions: TenderQuestion[];
  application: PopulatedApplication | null;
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
  const [attachments, setAttachments] = useState<UploadedFile[]>(() =>
    parseJson<UploadedFile[]>(application?.attachments, [])
  );
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const changesRef = useRef(0);
  const savedChangesRef = useRef(0);
  const firstRender = useRef(true);

  const baseFilled = REQUIRED_BASE.filter((key) => (base[key] ?? "").trim().length > 0).length;
  const answered = questions.filter((q) => !q.required || (answers[q.id] ?? "").trim().length >= 2).length;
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
        const result = await saveTenderDraft(tender.slug, { base, answers, attachments });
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
  }, [base, answers, attachments, locked, tender.slug]);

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
    const result = await saveTenderDraft(tender.slug, { base, answers, attachments });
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
      setError(blockers[0] ?? "Non puoi ancora inviare la candidatura.");
      return;
    }
    if (baseFilled < REQUIRED_BASE.length) {
      setError("Completa tutti i dati obbligatori prima di inviare.");
      return;
    }
    const missing = questions.filter((q) => q.required && (answers[q.id] ?? "").trim().length < 2);
    if (missing.length > 0) {
      setError(`Rispondi alle domande obbligatorie. Mancano ${missing.length} risposte.`);
      return;
    }

    setSubmitting(true);
    try {
      const result = await submitTender(tender.slug, { base, answers, attachments });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push(`/dashboard/candidature/${tender.slug}?ok=1`);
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
            <div>
              <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500">Candidatura</p>
              <p className="mt-1 font-mono text-[14px] font-semibold text-white">{application.applicationNumber}</p>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                Inviata {formatDate(application.submittedAt ?? application.createdAt, true)}
              </p>
            </div>
            <Badge tone={statusTone(application.status)} dot>
              {humanStatus(application.status)}
            </Badge>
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
                  {i + 1}. {q.label}
                </p>
                <p className="mt-1.5 whitespace-pre-line text-[12.5px] leading-relaxed text-slate-400">
                  {application.answers.find((a) => a.questionId === q.id)?.answer || "—"}
                </p>
              </div>
            ))}
          </div>
          {attachments.length > 0 && (
            <div className="mt-5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-300">
                <Paperclip className="h-3.5 w-3.5" /> Allegati
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {attachments.map((file) => (
                  <li key={file.url}>
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11.5px] text-slate-300 hover:text-brand-300"
                    >
                      {file.name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
          <p className="text-[12.5px] text-slate-400">
            La candidatura è in valutazione. Riceverai una notifica con la decisione dello staff.
          </p>
          <Link href="/dashboard/candidature" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Torna alle candidature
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
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Compilazione</p>
            <span className="text-[12px] font-semibold text-brand-300">{percent}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                percent === 100 ? "bg-emerald-500" : "bg-gradient-to-r from-brand-500 to-cyan-400"
              )}
              style={{ width: `${percent}%` }}
            />
          </div>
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
            <h2 className="text-[14.5px] font-semibold text-white">Dati del candidato</h2>
            <p className="text-[11.5px] text-slate-500">Dati IC e OOC richiesti dal bando.</p>
          </div>
        </div>
        <div className="mt-5 space-y-4">
          <FormGrid>
            <Field label="Nome IC" htmlFor="icName" required>
              <Input id="icName" value={base.icName ?? ""} onChange={(e) => updateBase("icName", e.target.value)} maxLength={80} />
            </Field>
            <Field label="Cognome IC" htmlFor="icSurname" required>
              <Input id="icSurname" value={base.icSurname ?? ""} onChange={(e) => updateBase("icSurname", e.target.value)} maxLength={80} />
            </Field>
            <Field label="Nome e cognome OOC" htmlFor="oocName" required>
              <Input id="oocName" value={base.oocName ?? ""} onChange={(e) => updateBase("oocName", e.target.value)} maxLength={120} />
            </Field>
            <Field label="Età" htmlFor="age" required>
              <Input id="age" type="number" min={14} max={99} value={base.age ?? ""} onChange={(e) => updateBase("age", e.target.value)} />
            </Field>
            <Field label="Steam Hex" htmlFor="steamHex" required>
              <Input id="steamHex" value={base.steamHex ?? ""} onChange={(e) => updateBase("steamHex", e.target.value)} className="font-mono text-[12.5px]" maxLength={30} />
            </Field>
            <Field label="Steam ID" htmlFor="steamId" hint="Facoltativo">
              <Input id="steamId" value={base.steamId ?? ""} onChange={(e) => updateBase("steamId", e.target.value)} className="font-mono text-[12.5px]" maxLength={30} />
            </Field>
            <Field label="Ore totali RP" htmlFor="rpHours" required>
              <Input id="rpHours" type="number" min={0} max={100000} value={base.rpHours ?? ""} onChange={(e) => updateBase("rpHours", e.target.value)} />
            </Field>
            <Field label="Disponibilità settimanale" htmlFor="availability" required>
              <Input id="availability" value={base.availability ?? ""} onChange={(e) => updateBase("availability", e.target.value)} maxLength={300} />
            </Field>
          </FormGrid>
          <Field label="Esperienze precedenti" htmlFor="previousExperience" required>
            <Textarea id="previousExperience" value={base.previousExperience ?? ""} onChange={(e) => updateBase("previousExperience", e.target.value)} rows={4} maxLength={2500} />
          </Field>
          <Field label="Motivazione" htmlFor="motivation" required>
            <Textarea id="motivation" value={base.motivation ?? ""} onChange={(e) => updateBase("motivation", e.target.value)} rows={4} maxLength={2500} />
          </Field>
          <Field label="Competenze" htmlFor="skills" required>
            <Textarea id="skills" value={base.skills ?? ""} onChange={(e) => updateBase("skills", e.target.value)} rows={4} maxLength={2500} />
          </Field>
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-[14.5px] font-semibold text-white">Domande del bando</h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">Risposte specifiche per {tender.name}.</p>
        <div className="mt-5 space-y-5">
          {questions.map((q, i) => {
            const value = answers[q.id] ?? "";
            const options = parseJson<string[]>(q.options, []);

            if (q.fieldType === "CHECKBOX") {
              return (
                <Checkbox
                  key={q.id}
                  checked={value === "Sì"}
                  onChange={(e) => updateAnswer(q.id, e.target.checked ? "Sì" : "")}
                  label={`${i + 1}. ${q.label}`}
                  description={q.helpText ?? undefined}
                />
              );
            }

            return (
              <Field
                key={q.id}
                label={`${i + 1}. ${q.label}`}
                htmlFor={`q-${q.id}`}
                hint={q.helpText ?? undefined}
                required={q.required}
              >
                {q.fieldType === "SELECT" ? (
                  <Select id={`q-${q.id}`} value={value} onChange={(e) => updateAnswer(q.id, e.target.value)}>
                    <option value="">Seleziona…</option>
                    {options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </Select>
                ) : q.fieldType === "TEXTAREA" ? (
                  <Textarea
                    id={`q-${q.id}`}
                    value={value}
                    onChange={(e) => updateAnswer(q.id, e.target.value)}
                    rows={4}
                    maxLength={8000}
                    placeholder={q.placeholder ?? "Scrivi la tua risposta…"}
                  />
                ) : (
                  <Input
                    id={`q-${q.id}`}
                    type={q.fieldType === "NUMBER" ? "number" : q.fieldType === "URL" ? "url" : "text"}
                    value={value}
                    onChange={(e) => updateAnswer(q.id, e.target.value)}
                    placeholder={q.placeholder ?? undefined}
                    maxLength={q.fieldType === "URL" ? 500 : 300}
                  />
                )}
              </Field>
            );
          })}
        </div>
      </section>

      <section className="glass rounded-2xl p-5 sm:p-6">
        <h2 className="text-[14.5px] font-semibold text-white">Allegati</h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          Facoltativo. Puoi allegare referenze, portfolio o documenti utili alla valutazione.
        </p>
        <div className="mt-4">
          <UploadField
            name="attachments"
            defaultValue={application?.attachments ?? "[]"}
            onChange={(files) => {
              changesRef.current += 1;
              setAttachments(files);
            }}
          />
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
        <p className="max-w-md text-[11.5px] leading-relaxed text-slate-500">
          Dopo l&apos;invio la candidatura non sarà modificabile fino alla decisione dello staff.
        </p>
        <Button type="button" onClick={handleSubmit} disabled={submitting || !canSubmit}>
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Invia candidatura
        </Button>
      </div>
    </div>
  );
}
