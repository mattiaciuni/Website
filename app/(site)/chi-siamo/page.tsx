import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Compass,
  Gavel,
  Globe2,
  HeartHandshake,
  Lightbulb,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { SectionHeading } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Chi siamo",
  description:
    "Riverside RP: una community roleplay italiana fondata su storie coerenti, rispetto e qualità della scena.",
};

export default function AboutPage() {
  return (
    <>
      <section className="relative overflow-hidden border-b border-white/[0.05]">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-40 mask-fade-bottom" />
        <div className="pointer-events-none absolute left-1/2 top-[-180px] h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-brand-600/20 blur-[120px]" />
        <div className="container-page relative py-16 sm:py-20">
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-400">Chi siamo</p>
          <h1 className="mt-4 max-w-3xl text-balance font-display text-4xl font-medium uppercase leading-[1.02] tracking-wide text-white sm:text-5xl lg:text-6xl">
            Una città scritta dalle persone, non dagli script
          </h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-slate-400 sm:text-base">
            Riverside RP nasce da un'idea semplice: il roleplay migliore è quello che nasce dalle
            relazioni. Ogni personaggio ha una storia, ogni storia ha conseguenze, ogni conseguenza
            costruisce la città.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/bandi" className={buttonClass({ size: "lg" })}>
              Scopri le opportunità <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/regolamento" className={buttonClass({ variant: "secondary", size: "lg" })}>
              Leggi il regolamento
            </Link>
          </div>
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <div className="grid gap-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <SectionHeading
              eyebrow="La nostra visione"
              title="Qualità, coerenza, rispetto"
              description="Riverside non è un palcoscenico per protagonisti assoluti. È un ecosistema in cui cittadini, attività, fazioni e istituzioni collaborano a una storia comune."
            />
            <div className="mt-7 space-y-5 text-[14px] leading-relaxed text-slate-400">
              <p>
                Crediamo che un server roleplay si misuri dalla profondità delle sue scene, non dal
                numero di giocatori online. Per questo investiamo in un processo di whitelist serio,
                in un regolamento chiaro e in un team di staff formato.
              </p>
              <p>
                Ogni candidatura viene letta, valutata e archiviata. Ogni decisione amministrativa è
                tracciata. Ogni cittadino può consultare lo stato delle proprie richieste in tempo
                reale, senza dipendere da messaggi privati o attese infinite.
              </p>
              <p>
                Il nostro obiettivo è offrire un ambiente maturo, inclusivo e stimolante, dove chi
                interpreta un personaggio può crescere, sbagliare, ricominciare e lasciare il segno.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { icon: Compass, title: "Storie prima di tutto", text: "Scene costruite, non improvvisate a discapito degli altri." },
              { icon: ShieldCheck, title: "Regole applicate", text: "Un regolamento unico, pubblico e verificato dallo staff." },
              { icon: HeartHandshake, title: "Rispetto reciproco", text: "Nessuna tolleranza per tossicità e molestie." },
              { icon: Lightbulb, title: "Evoluzione continua", text: "Il portale e la città crescono con i feedback della community." },
            ].map((v) => (
              <div key={v.title} className="glass rounded-2xl p-5">
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-brand-500/20 bg-brand-500/[0.08] text-brand-300">
                  <v.icon size={18} />
                </span>
                <p className="mt-4 text-[13.5px] font-semibold text-white">{v.title}</p>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-500">{v.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-y border-white/[0.05] bg-white/[0.012] py-16 sm:py-20">
        <div className="container-page">
          <SectionHeading
            eyebrow="Come lavoriamo"
            title="Un'organizzazione trasparente"
            description="Ruoli chiari, responsabilità definite e strumenti condivisi."
            align="center"
          />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              { icon: Gavel, title: "Staff strutturato", text: "Founder, management, responsabili di area e staff operativo con permessi dedicati." },
              { icon: Users, title: "Community attiva", text: "Canali Discord, eventi e iniziative aperte a tutti i cittadini." },
              { icon: Globe2, title: "Portale integrato", text: "Whitelist, bandi, appuntamenti e notifiche in un unico sistema." },
            ].map((item, i) => (
              <div key={item.title} className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-ink-850/70 p-6">
                <span className="absolute right-5 top-5 font-display text-3xl font-medium text-white/[0.06]">0{i + 1}</span>
                <span className="grid h-11 w-11 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-brand-300">
                  <item.icon size={19} />
                </span>
                <h3 className="mt-4 text-[15px] font-semibold text-white">{item.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-400">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-16 sm:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-2">
          <div className="glass relative overflow-hidden rounded-3xl p-8">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand-500/15 blur-3xl" />
            <Sparkles className="h-7 w-7 text-brand-400" />
            <p className="mt-5 font-display text-2xl font-medium uppercase leading-snug tracking-wide text-white sm:text-3xl">
              “Non cerchiamo i protagonisti. Cerchiamo persone che rendano migliore la storia degli altri.”
            </p>
            <p className="mt-4 text-[12px] font-medium uppercase tracking-[0.18em] text-slate-500">
              Staff Riverside RP
            </p>
          </div>
          <div>
            <SectionHeading
              eyebrow="Entra nel team"
              title="Stiamo costruendo il futuro della città"
              description="Cerchiamo staff, responsabili di area, streamer e gestori di attività. Ogni ruolo ha un bando dedicato con requisiti e domande specifiche."
            />
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/bandi/staff" className={buttonClass({ variant: "outline" })}>
                Bando Staff <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/bandi/streamer" className={buttonClass({ variant: "secondary" })}>
                Programma Streamer
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
