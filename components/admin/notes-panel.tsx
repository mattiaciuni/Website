"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquarePlus, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { addAdminNote, deleteAdminNote } from "@/app/actions/admin";

export type AdminNoteItem = {
  id: string;
  body: string;
  createdAt: string;
  authorName: string;
};

export function AdminNotesPanel({
  userId,
  notes,
  canDelete,
}: {
  userId: string;
  notes: AdminNoteItem[];
  canDelete: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function add() {
    if (body.trim().length < 2) {
      setError("Scrivi una nota più lunga.");
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const result = await addAdminNote({ userId, body });
        if (!result.ok) {
          setError(result.error ?? "Impossibile salvare la nota.");
          return;
        }
        setBody("");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Impossibile salvare la nota.");
      }
    });
  }

  function remove(id: string) {
    if (!window.confirm("Eliminare questa nota interna?")) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await deleteAdminNote(id);
        if (!result.ok) {
          setError(result.error ?? "Impossibile eliminare la nota.");
          return;
        }
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Impossibile eliminare la nota.");
      }
    });
  }

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
        <MessageSquarePlus className="h-4 w-4 text-brand-400" /> Note interne
      </h2>
      <p className="mt-0.5 text-[11px] text-slate-500">
        Visibili solo allo staff. Non vengono inviate all&apos;utente.
      </p>

      <div className="mt-3">
        <Textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Aggiungi una nota sull'utente o sulla valutazione…"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          {error ? (
            <Alert tone="danger" className="flex-1 py-1.5">
              {error}
            </Alert>
          ) : (
            <span />
          )}
          <Button type="button" size="sm" onClick={add} disabled={isPending}>
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MessageSquarePlus className="h-3.5 w-3.5" />}
            Aggiungi nota
          </Button>
        </div>
      </div>

      {notes.length > 0 && (
        <ul className="mt-4 space-y-2">
          {notes.map((note) => (
            <li
              key={note.id}
              className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="whitespace-pre-line text-[12px] leading-relaxed text-slate-300">{note.body}</p>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => remove(note.id)}
                    disabled={isPending}
                    className="shrink-0 text-slate-600 transition hover:text-red-400"
                    title="Elimina nota"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-1 text-[10px] text-slate-600">
                {note.authorName} · {note.createdAt}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
