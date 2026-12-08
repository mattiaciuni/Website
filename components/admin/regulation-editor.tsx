"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, EyeOff, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import {
  createRegulationVersion,
  publishRegulation,
  updateRegulationSection,
} from "@/app/actions/admin-content";

export function PublishButton({ id, isPublished }: { id: string; isPublished: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div>
      <Button
        type="button"
        size="sm"
        variant={isPublished ? "secondary" : "primary"}
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const result = await publishRegulation({ id, publish: !isPublished });
            if (!result.ok) setError(result.error ?? "Errore");
            else router.refresh();
          })
        }
      >
        {isPending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : isPublished ? (
          <EyeOff className="h-3.5 w-3.5" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5" />
        )}
        {isPublished ? "Rimuovi pubblicazione" : "Pubblica versione"}
      </Button>
      {error && <p className="mt-1 text-[10.5px] text-red-400">{error}</p>}
    </div>
  );
}

export function SectionEditor({
  id,
  title,
  content,
}: {
  id: string;
  title: string;
  content: string;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState({ title, content });
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
      <Field label="Titolo sezione" htmlFor={`section-title-${id}`}>
        <Input
          id={`section-title-${id}`}
          value={draft.title}
          onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
          maxLength={160}
        />
      </Field>
      <div className="mt-2">
        <Field label="Contenuto" htmlFor={`section-content-${id}`}>
          <Textarea
            id={`section-content-${id}`}
            value={draft.content}
            onChange={(event) => setDraft((prev) => ({ ...prev, content: event.target.value }))}
            rows={6}
            maxLength={20000}
          />
        </Field>
      </div>
      {error && (
        <Alert tone="danger" className="mt-2">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" className="mt-2">
          {notice}
        </Alert>
      )}
      <div className="mt-2 flex justify-end">
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setError(null);
            setNotice(null);
            startTransition(async () => {
              const result = await updateRegulationSection({ id, ...draft });
              if (!result.ok) setError(result.error ?? "Errore");
              else {
                setNotice("Sezione aggiornata.");
                router.refresh();
              }
            });
          }}
        >
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Salva sezione
        </Button>
      </div>
    </div>
  );
}

export function NewRegulationVersion() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("Regolamento Ufficiale");
  const [sections, setSections] = useState([{ title: "", content: "" }]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function updateSection(index: number, patch: Partial<{ title: string; content: string }>) {
    setSections((prev) => prev.map((section, i) => (i === index ? { ...section, ...patch } : section)));
  }

  return (
    <div>
      <Button type="button" size="sm" onClick={() => setOpen((value) => !value)}>
        <Plus className="h-4 w-4" /> Nuova versione
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4 backdrop-blur-sm">
          <div className="mx-auto my-8 w-full max-w-2xl rounded-2xl border border-white/10 bg-ink-900 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-white">Nuova versione del regolamento</h2>
              <button type="button" onClick={() => setOpen(false)} className="text-slate-500 hover:text-white">
                ✕
              </button>
            </div>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              La nuova versione viene salvata come bozza e non modifica quella attualmente pubblicata.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Versione" htmlFor="new-regulation-version" required hint="Es. 1.1">
                <Input
                  id="new-regulation-version"
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                  maxLength={20}
                />
              </Field>
              <Field label="Titolo" htmlFor="new-regulation-title" required>
                <Input
                  id="new-regulation-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={160}
                />
              </Field>
            </div>

            <div className="mt-4 space-y-3">
              {sections.map((section, index) => (
                <div key={index} className="rounded-xl border border-white/[0.07] p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11.5px] font-semibold text-slate-300">Sezione {index + 1}</p>
                    {sections.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSections((prev) => prev.filter((_, i) => i !== index))}
                        className="text-slate-600 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <Input
                    value={section.title}
                    onChange={(event) => updateSection(index, { title: event.target.value })}
                    placeholder="Titolo della sezione"
                    className="mt-2"
                    maxLength={160}
                  />
                  <Textarea
                    value={section.content}
                    onChange={(event) => updateSection(index, { content: event.target.value })}
                    placeholder="Contenuto della sezione"
                    rows={4}
                    className="mt-2"
                    maxLength={20000}
                  />
                </div>
              ))}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setSections((prev) => [...prev, { title: "", content: "" }])}
              >
                <Plus className="h-3.5 w-3.5" /> Aggiungi sezione
              </Button>
            </div>

            {error && (
              <Alert tone="danger" className="mt-3">
                {error}
              </Alert>
            )}

            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Annulla
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isPending}
                onClick={() => {
                  setError(null);
                  startTransition(async () => {
                    const result = await createRegulationVersion({ version, title, sections });
                    if (!result.ok) {
                      setError(result.error ?? "Errore");
                      return;
                    }
                    setOpen(false);
                    router.refresh();
                  });
                }}
              >
                {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Crea versione
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
