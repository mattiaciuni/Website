"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type UploadedFile = { url: string; name: string; size: number };

export function UploadField({
  name,
  multiple = true,
  accept = "image/png,image/jpeg,image/webp,application/pdf",
  label = "Allega documenti",
  hint = "PNG, JPG, WEBP o PDF · massimo 8 MB per file",
  defaultValue,
  onChange,
}: {
  name: string;
  multiple?: boolean;
  accept?: string;
  label?: string;
  hint?: string;
  defaultValue?: string;
  onChange?: (files: UploadedFile[]) => void;
}) {
  const [files, setFiles] = useState<UploadedFile[]>(() => {
    if (!defaultValue) return [];
    try {
      const parsed = JSON.parse(defaultValue);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const initialised = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!initialised.current) {
      initialised.current = true;
      return;
    }
    onChangeRef.current?.(files);
  }, [files]);

  async function handleFiles(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(list).slice(0, 5)) {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body });
        const data = (await res.json()) as UploadedFile & { error?: string };
        if (!res.ok) throw new Error(data.error || "Caricamento non riuscito");
        setFiles((prev) => (multiple ? [...prev, data] : [data]));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Caricamento non riuscito");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div>
      <p className="label-base">{label}</p>
      <div className="rounded-xl border border-dashed border-white/12 bg-white/[0.02] p-4">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
            {uploading ? "Caricamento…" : "Seleziona file"}
          </Button>
          <span className="text-[12px] text-slate-500">{hint}</span>
        </div>

        {files.length > 0 && (
          <ul className="mt-3 space-y-2">
            {files.map((file) => (
              <li
                key={file.url}
                className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-ink-900/60 px-3 py-2"
              >
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-w-0 items-center gap-2 text-[12px] text-slate-300 hover:text-brand-300"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{file.name}</span>
                  <span className="shrink-0 text-slate-600">{(file.size / 1024).toFixed(0)} KB</span>
                </a>
                <button
                  type="button"
                  onClick={() => setFiles((prev) => prev.filter((f) => f.url !== file.url))}
                  className="rounded-md p-1 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400"
                  aria-label="Rimuovi allegato"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <input type="hidden" name={name} value={JSON.stringify(files)} />
      {error && <p className={cn("mt-2 text-[12px] text-red-400")}>{error}</p>}
    </div>
  );
}
