import type { Metadata } from "next";
import { ArrowUpRight, Clock, LifeBuoy, Mail, MessageCircleQuestion, ShieldQuestion } from "lucide-react";
import { config } from "@/lib/config";
import { PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { DiscordIcon } from "@/components/site/social-icons";

export const metadata: Metadata = {
  title: "Contatti",
  description: "Contatta lo staff di Riverside RP per supporto su whitelist, bandi e appuntamenti.",
};

const FAQ = [
  {
    q: "Come faccio a entrare nel server?",
    a: "Accedi al portale con Discord, completa la verifica automatica nel server ufficiale, compila il background del personaggio e invia la richiesta di whitelist. Lo staff valuterà la candidatura.",
  },
  {
    q: "Non riesco a verificare il mio account, cosa faccio?",
    a: "Assicurati di essere nel server Discord ufficiale con il ruolo richiesto. Se il problema persiste, apri un ticket nella sezione supporto del Discord.",
  },
  {
    q: "Quante candidature posso inviare ai bandi?",
    a: "Puoi inviare una candidatura per ciascun bando. Se una candidatura viene rifiutata, lo staff può consentirti di inviarne una nuova secondo le regole del bando.",
  },
  {
    q: "Come funzionano gli appuntamenti EMS e LSPD?",
    a: "Prenota dal portale scegliendo servizio, data e uno slot disponibile. Riceverai aggiornamenti sullo stato dell'appuntamento direttamente nella tua area personale.",
  },
  {
    q: "Perché il mio login Discord non funziona?",
    a: "Verifica di aver autorizzato l'applicazione Discord e che la sessione non sia scaduta. Se il problema persiste, contatta lo staff indicando il tuo Discord ID.",
  },
];

export default function ContactPage() {
  return (
    <div className="container-page py-12 sm:py-16">
      <PageHeader
        eyebrow="Supporto"
        title="Contatti"
        description="Hai bisogno di assistenza su whitelist, candidature o appuntamenti? Il modo più rapido è aprire un ticket nel Discord ufficiale."
        crumbs={[{ label: "Home", href: "/" }, { label: "Contatti" }]}
      />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="glass flex flex-col rounded-2xl p-6 lg:col-span-2">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#5865F2]/15 text-[#8b95ff]">
            <DiscordIcon className="h-5 w-5" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-white">Discord ufficiale</h2>
          <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-slate-400">
            Il canale principale per supporto, segnalazioni e comunicazioni. Apri un ticket nella
            sezione dedicata: lo staff competente risponderà il prima possibile.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            {config.community.invite ? (
              <a
                href={config.community.invite}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({ variant: "discord" })}
              >
                <DiscordIcon className="h-4 w-4" /> Entra nel Discord
              </a>
            ) : (
              <span className="text-[12px] text-slate-500">
                L&apos;invito Discord non è ancora configurato. Lo staff pubblicherà il link ufficiale.
              </span>
            )}
            <a href={`mailto:${config.community.email}`} className={buttonClass({ variant: "secondary" })}>
              <Mail className="h-4 w-4" /> Scrivi una email
            </a>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {[
              {
                icon: MessageCircleQuestion,
                title: "Whitelist e background",
                text: "Dubbi su una candidatura o sul questionario?",
              },
              {
                icon: ShieldQuestion,
                title: "Segnalazioni",
                text: "Segnala comportamenti contrari al regolamento.",
              },
            ].map((item) => (
              <div key={item.title} className="flex gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
                <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" />
                <div>
                  <p className="text-[12.5px] font-semibold text-slate-200">{item.title}</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{item.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <div className="glass rounded-2xl p-6">
            <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
              <Clock className="h-4 w-4 text-brand-400" /> Tempi di risposta
            </p>
            <ul className="mt-3 space-y-2 text-[12.5px] text-slate-400">
              <li className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                <span>Ticket Discord</span>
                <span className="font-medium text-slate-200">entro 24h</span>
              </li>
              <li className="flex items-center justify-between border-b border-white/[0.05] pb-2">
                <span>Whitelist</span>
                <span className="font-medium text-slate-200">1–5 giorni</span>
              </li>
              <li className="flex items-center justify-between">
                <span>Bandi</span>
                <span className="font-medium text-slate-200">2–7 giorni</span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-brand-500/20 bg-brand-500/[0.05] p-6">
            <LifeBuoy className="h-6 w-6 text-brand-300" />
            <p className="mt-3 text-[13px] font-semibold text-white">Prima di scrivere</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-slate-400">
              Controlla lo stato delle tue richieste nella dashboard: spesso la risposta è già lì.
            </p>
            <a
              href="/dashboard"
              className="mt-4 inline-flex items-center gap-1 text-[12px] font-medium text-brand-300 hover:text-brand-200"
            >
              Apri la dashboard <ArrowUpRight className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>

      <div className="mt-12">
        <h2 className="text-lg font-semibold text-white">Domande frequenti</h2>
        <div className="mt-4 space-y-2.5">
          {FAQ.map((item) => (
            <details key={item.q} className="group glass rounded-xl px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[13.5px] font-medium text-slate-200">
                {item.q}
                <span className="text-slate-500 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 border-t border-white/[0.06] pt-3 text-[13px] leading-relaxed text-slate-400">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
