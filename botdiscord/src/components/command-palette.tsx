"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ManagementGroup, ManagementItem } from "./management-shell";

type Result = { label: string; href: string; detail?: string; group: string };
const normalize = (value: string) => value.toLocaleLowerCase("it").normalize("NFD").replace(/\p{M}/gu, "");

export default function CommandPalette({ groups, recent, close, chooseTheme }: {
  groups: ManagementGroup[];
  recent: ManagementItem[];
  close: () => void;
  chooseTheme: (theme: "system" | "dark" | "light") => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<{ query: string; results: Result[]; failed: boolean }>({ query: "", results: [], failed: false });
  const search = query.trim();
  const term = normalize(search);
  const grouped = groups.map((group) => ({
    key: group.key, label: group.label,
    items: group.items.filter((item) => normalize(`${item.label} ${group.label} ${item.href}`).includes(term)),
  })).filter((group) => group.items.length);
  const remoteMatches = new Map<string, Result[]>();
  for (const result of remote.query === search ? remote.results : []) {
    const matches = remoteMatches.get(result.group) ?? [];
    matches.push(result);
    remoteMatches.set(result.group, matches);
  }
  const themes = [{ key: "light", label: "Tema chiaro" }, { key: "dark", label: "Tema scuro" }, { key: "system", label: "Tema di sistema" }] as const;
  const themeResults = themes.filter((theme) => normalize(theme.label).includes(term));

  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element?.showModal();
    input.current?.focus();
    return () => {
      element?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (search.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/admin/search?q=${encodeURIComponent(search)}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Ricerca non disponibile");
        const results: Result[] = await response.json();
        if (!controller.signal.aborted) setRemote({ query: search, results, failed: false });
      } catch {
        if (!controller.signal.aborted) setRemote({ query: search, results: [], failed: true });
      }
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search]);

  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    const results = [...event.currentTarget.querySelectorAll<HTMLElement>(".palette-result")];
    if (!results.length) return;
    if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault();
      results[0].click();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const current = results.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? current + 1 : current === -1 ? results.length - 1 : current - 1;
    (results[next] ?? input.current)?.focus();
  }

  function resultLink(result: { label: string; href: string; detail?: string }) {
    return <Link key={`${result.href}:${result.label}`} href={result.href} className="palette-result" prefetch={false} onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      close();
      router.push(result.href);
    }}><span>{result.label}</span>{result.detail ? <small>{result.detail}</small> : null}</Link>;
  }
  return <dialog ref={dialog} className="ui-dialog command-palette" aria-label="Ricerca globale" onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }} onKeyDown={keyboard}>
    <div className="palette-input">
      <Search size={18} aria-hidden="true" />
      <input ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={100}
        aria-label="Cerca pagine, utenti e pratiche" placeholder="Cerca pagine, utenti e pratiche…" />
      <button className="btn ghost icon-button" aria-label="Chiudi ricerca" onClick={close}><X size={15} /></button>
    </div>
    <div className="palette-results">
      {!search && recent.length ? <section><h3>Recenti</h3>{recent.map(resultLink)}</section> : null}
      {[...remoteMatches].map(([group, matches]) => <section key={group}><h3>{group}</h3>{matches.map(resultLink)}</section>)}
      {grouped.map((group) => <section key={group.key}><h3>{group.label}</h3>{group.items.map(resultLink)}</section>)}
      {themeResults.length ? <section><h3>Azioni</h3>{themeResults.map((theme) => <button key={theme.key} className="palette-result" onClick={() => { chooseTheme(theme.key); close(); }}>{theme.label}</button>)}</section> : null}
      <div role="status">
        {search.length >= 2 && remote.query !== search ? <p className="empty">Ricerca nelle pratiche…</p> :
          search.length >= 2 && remote.failed ? <p className="empty">Ricerca nelle pratiche non disponibile.</p> :
          !grouped.length && !themeResults.length && !remoteMatches.size ? <p className="empty">Nessun risultato.</p> : null}
      </div>
    </div>
    <div className="palette-footer row"><ArrowUp size={12} /><ArrowDown size={12} /> Naviga <kbd>Invio</kbd> Apri <kbd>Esc</kbd> Chiudi</div>
  </dialog>;
}
