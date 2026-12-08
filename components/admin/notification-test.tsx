"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { Alert } from "@/components/ui/layout";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { dispatchTestNotification } from "@/app/actions/admin";

const CHANNELS = [
  { value: "admin", label: "Admin" },
  { value: "applications", label: "Candidature" },
  { value: "whitelist", label: "Whitelist" },
  { value: "ems", label: "EMS" },
  { value: "lspd", label: "LSPD" },
];

export function NotificationTest() {
  const router = useRouter();
  const [channel, setChannel] = useState("admin");
  const [message, setMessage] = useState("Test notifica dal pannello amministrativo di Riverside RP.");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="flex items-center gap-2 text-[14px] font-semibold text-white">
        <Send className="h-4 w-4 text-brand-400" /> Invia notifica di test
      </h2>
      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
        Invia un embed di prova al webhook selezionato. Se il webhook non è configurato, l&apos;invio
        viene registrato come &laquo;skipped&raquo; nel log.
      </p>

      <div className="mt-3 space-y-3">
        <Field label="Canale" htmlFor="test-channel">
          <Select id="test-channel" value={channel} onChange={(event) => setChannel(event.target.value)}>
            {CHANNELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Messaggio" htmlFor="test-message" hint="Massimo 800 caratteri.">
          <Input
            id="test-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={800}
          />
        </Field>

        {error && <Alert tone="danger">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setError(null);
            setNotice(null);
            startTransition(async () => {
              try {
                const result = await dispatchTestNotification(channel, message);
                if (!result.ok) {
                  setError(result.error ?? "Invio non riuscito.");
                  return;
                }
                setNotice("Notifica inviata. Controlla il log per l'esito.");
                router.refresh();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Invio non riuscito.");
              }
            });
          }}
        >
          {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Invia test
        </Button>
      </div>
    </section>
  );
}
