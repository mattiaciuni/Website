"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Checkbox } from "@/components/ui/form";
import {
  deleteTender,
  deleteTenderQuestion,
  saveTender,
  saveTenderQuestion,
  toggleTenderStatus,
} from "@/app/actions/admin-content";

type TenderValue = {
  id: string;
  name: string;
  category: string;
  shortDescription: string;
  description: string;
  requirements: string;
  slots: number;
  status: string;
  isActive: boolean;
  opensAt: string;
  closesAt: string;
  sortOrder: number;
  discordRoleId: string;
  autoAssignRole: boolean;
  extraInfo: string;
};

export function TenderRowActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const result = await toggleTenderStatus(id);
            if (!result.ok) setError(result.error ?? "Errore");
            else router.refresh();
          })
        }
        className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-brand-500/30 hover:text-white"
      >
        {isPending ? "…" : status === "OPEN" ? "Chiudi" : "Apri"}
      </button>
      {error && <span className="text-[10px] text-red-400">{error}</span>}
    </div>
  );
}

export function TenderEditor({ tender }: { tender: TenderValue }) {
  const router = useRouter();
  const [form, setForm] = useState(tender);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function update<K extends keyof TenderValue>(key: K, value: TenderValue[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function save() {
    setError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await saveTender({ ...form, id: tender.id });
        if (!result.ok) {
          setError(result.error ?? "Salvataggio non riuscito.");
          return;
        }
        setNotice("Bando aggiornato.");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
      }
    });
  }

  function remove() {
    if (!window.confirm("Eliminare definitivamente il bando? Operazione irreversibile.")) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteTender(tender.id);
        if (!result.ok) {
          setError(result.error ?? "Eliminazione non riuscita.");
          return;
        }
        router.push("/admin/bandi");
      } catch (err) {
        setError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="text-[14.5px] font-semibold text-white">Dettagli del bando</h2>
      <div className="mt-4 space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" htmlFor="tender-name" required>
            <Input id="tender-name" value={form.name} onChange={(e) => update("name", e.target.value)} maxLength={160} />
          </Field>
          <Field label="Categoria" htmlFor="tender-category" required>
            <Input id="tender-category" value={form.category} onChange={(e) => update("category", e.target.value)} maxLength={80} />
          </Field>
          <Field label="Posti disponibili" htmlFor="tender-slots" required>
            <Input
              id="tender-slots"
              type="number"
              min={1}
              max={500}
              value={form.slots}
              onChange={(e) => update("slots", Number.parseInt(e.target.value || "1", 10))}
            />
          </Field>
          <Field label="Stato" htmlFor="tender-status" required>
            <Select id="tender-status" value={form.status} onChange={(e) => update("status", e.target.value)}>
              <option value="OPEN">Aperto</option>
              <option value="CLOSED">Chiuso</option>
              <option value="DRAFT">Bozza</option>
              <option value="ARCHIVED">Archiviato</option>
            </Select>
          </Field>
          <Field label="Apre il" htmlFor="tender-opens">
            <Input id="tender-opens" type="date" value={form.opensAt} onChange={(e) => update("opensAt", e.target.value)} />
          </Field>
          <Field label="Chiude il" htmlFor="tender-closes">
            <Input id="tender-closes" type="date" value={form.closesAt} onChange={(e) => update("closesAt", e.target.value)} />
          </Field>
          <Field label="Ordine" htmlFor="tender-order" hint="Numeri più bassi compaiono prima.">
            <Input
              id="tender-order"
              type="number"
              value={form.sortOrder}
              onChange={(e) => update("sortOrder", Number.parseInt(e.target.value || "0", 10))}
            />
          </Field>
          <Field label="Discord Role ID" htmlFor="tender-role" hint="Ruolo assegnato all'approvazione (opzionale).">
            <Input id="tender-role" value={form.discordRoleId} onChange={(e) => update("discordRoleId", e.target.value)} maxLength={40} />
          </Field>
        </div>

        <Field label="Descrizione breve" htmlFor="tender-short" required hint="Visibile nelle card del sito.">
          <Input
            id="tender-short"
            value={form.shortDescription}
            onChange={(e) => update("shortDescription", e.target.value)}
            maxLength={300}
          />
        </Field>
        <Field label="Descrizione completa" htmlFor="tender-description" required>
          <Textarea
            id="tender-description"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            rows={5}
            maxLength={8000}
          />
        </Field>
        <Field label="Requisiti" htmlFor="tender-requirements" hint="Un requisito per riga.">
          <Textarea
            id="tender-requirements"
            value={form.requirements}
            onChange={(e) => update("requirements", e.target.value)}
            rows={5}
            maxLength={5000}
          />
        </Field>
        <Field label="Informazioni aggiuntive" htmlFor="tender-extra">
          <Textarea
            id="tender-extra"
            value={form.extraInfo}
            onChange={(e) => update("extraInfo", e.target.value)}
            rows={3}
            maxLength={3000}
          />
        </Field>

        <Checkbox
          checked={form.isActive}
          onChange={(e) => update("isActive", e.target.checked)}
          label="Bando attivo"
          description="Se disattivato non compare nel sito pubblico."
        />
        <Checkbox
          checked={form.autoAssignRole}
          onChange={(e) => update("autoAssignRole", e.target.checked)}
          label="Assegna automaticamente il ruolo Discord"
          description="Richiede il bot configurato e il Discord Role ID."
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4">
          <Button type="button" variant="danger" size="sm" onClick={remove} disabled={isPending}>
            <Trash2 className="h-3.5 w-3.5" /> Elimina bando
          </Button>
          <Button type="button" onClick={save} disabled={isPending}>
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salva modifiche
          </Button>
        </div>
      </div>
    </section>
  );
}

type QuestionValue = {
  id: string;
  label: string;
  fieldType: string;
  options: string;
  placeholder: string | null;
  helpText: string | null;
  required: boolean;
  order: number;
};

const EMPTY_QUESTION: QuestionValue = {
  id: "",
  label: "",
  fieldType: "TEXTAREA",
  options: "",
  placeholder: "",
  helpText: "",
  required: true,
  order: 0,
};

export function QuestionEditor({
  tenderId,
  questions,
}: {
  tenderId: string;
  questions: QuestionValue[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<QuestionValue>(EMPTY_QUESTION);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function startNew() {
    setEditing("new");
    setDraft({ ...EMPTY_QUESTION, order: questions.length });
    setError(null);
  }

  function startEdit(question: QuestionValue) {
    setEditing(question.id);
    setDraft(question);
    setError(null);
  }

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveTenderQuestion({ ...draft, tenderId });
        if (!result.ok) {
          setError(result.error ?? "Salvataggio non riuscito.");
          return;
        }
        setEditing(null);
        setDraft(EMPTY_QUESTION);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
      }
    });
  }

  function remove(id: string) {
    if (!window.confirm("Eliminare questa domanda? Le risposte esistenti resteranno nello storico.")) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteTenderQuestion(id);
        if (!result.ok) {
          setError(result.error ?? "Eliminazione non riuscita.");
          return;
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Eliminazione non riuscita.");
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[14.5px] font-semibold text-white">Domande del bando</h2>
          <p className="text-[11px] text-slate-500">{questions.length} domande configurate.</p>
        </div>
        <Button type="button" size="sm" variant="secondary" onClick={startNew} disabled={isPending}>
          <Plus className="h-3.5 w-3.5" /> Nuova domanda
        </Button>
      </div>

      {error && (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      )}

      {editing && (
        <div className="mt-4 rounded-xl border border-brand-500/20 bg-brand-500/[0.04] p-4">
          <p className="text-[12px] font-semibold text-brand-200">
            {editing === "new" ? "Nuova domanda" : "Modifica domanda"}
          </p>
          <div className="mt-3 space-y-3">
            <Field label="Testo della domanda" htmlFor="question-label" required>
              <Input
                id="question-label"
                value={draft.label}
                onChange={(e) => setDraft((prev) => ({ ...prev, label: e.target.value }))}
                maxLength={300}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tipo" htmlFor="question-type">
                <Select
                  id="question-type"
                  value={draft.fieldType}
                  onChange={(e) => setDraft((prev) => ({ ...prev, fieldType: e.target.value }))}
                >
                  <option value="TEXT">Testo breve</option>
                  <option value="TEXTAREA">Testo lungo</option>
                  <option value="NUMBER">Numero</option>
                  <option value="URL">URL</option>
                  <option value="SELECT">Menu a tendina</option>
                  <option value="CHECKBOX">Casella di conferma</option>
                </Select>
              </Field>
              <Field label="Ordine" htmlFor="question-order">
                <Input
                  id="question-order"
                  type="number"
                  value={draft.order}
                  onChange={(e) => setDraft((prev) => ({ ...prev, order: Number.parseInt(e.target.value || "0", 10) }))}
                />
              </Field>
            </div>
            {draft.fieldType === "SELECT" && (
              <Field label="Opzioni" htmlFor="question-options" hint="Una per riga.">
                <Textarea
                  id="question-options"
                  value={draft.options}
                  onChange={(e) => setDraft((prev) => ({ ...prev, options: e.target.value }))}
                  rows={3}
                />
              </Field>
            )}
            <Field label="Testo di aiuto" htmlFor="question-help">
              <Input
                id="question-help"
                value={draft.helpText ?? ""}
                onChange={(e) => setDraft((prev) => ({ ...prev, helpText: e.target.value }))}
                maxLength={300}
              />
            </Field>
            <Checkbox
              checked={draft.required}
              onChange={(e) => setDraft((prev) => ({ ...prev, required: e.target.checked }))}
              label="Risposta obbligatoria"
            />
            <div className="flex gap-2">
              <Button type="button" size="sm" onClick={save} disabled={isPending}>
                {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Salva
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>
                Annulla
              </Button>
            </div>
          </div>
        </div>
      )}

      <ul className="mt-4 space-y-2">
        {questions.map((question, index) => (
          <li
            key={question.id}
            className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-slate-200">
                {index + 1}. {question.label}
              </p>
              <p className="text-[10.5px] text-slate-600">
                {question.fieldType} · {question.required ? "obbligatoria" : "facoltativa"} · ordine{" "}
                {question.order}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => startEdit(question)}
                disabled={isPending}
                className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-brand-300"
                title="Modifica"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => remove(question.id)}
                disabled={isPending}
                className="grid h-7 w-7 place-items-center rounded-lg text-slate-500 transition hover:bg-white/[0.06] hover:text-red-300"
                title="Elimina"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NewTenderButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <>
      <Button type="button" size="sm" onClick={() => setOpen((value) => !value)}>
        <Plus className="h-4 w-4" /> Nuovo bando
      </Button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-ink-900 p-5">
            <h2 className="text-[15px] font-semibold text-white">Crea un nuovo bando</h2>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Verrà creato in stato bozza e potrai aggiungere domande e dettagli.
            </p>
            <div className="mt-4">
              <Field label="Nome del bando" htmlFor="new-tender-name" required>
                <Input
                  id="new-tender-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Es. Nuova concessionaria"
                  maxLength={160}
                />
              </Field>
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
                disabled={isPending || name.trim().length < 3}
                onClick={() =>
                  startTransition(async () => {
                    try {
                      const result = await saveTender({
                        name,
                        category: "Attività",
                        shortDescription: "Nuovo bando da configurare.",
                        description: "Completa la descrizione del bando dal pannello di gestione.",
                        requirements: "Nessun requisito specificato.",
                        slots: 1,
                        status: "DRAFT",
                        isActive: false,
                      });
                      if (!result.ok || !result.id) {
                        setError(result.ok ? "Errore" : result.error);
                        return;
                      }
                      router.push(`/admin/bandi/${result.id}`);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Creazione non riuscita.");
                    }
                  })
                }
              >
                {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Crea bando
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
