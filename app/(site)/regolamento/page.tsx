import Link from "next/link";
import type { Metadata } from "next";
import { BookOpen, CalendarDays, CheckCircle2, FileText, ShieldCheck } from "lucide-react";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Alert, EmptyState, PageHeader } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Regolamento",
  description: "Il regolamento ufficiale di Riverside RP: principi, roleplay, condotta, sanzioni.",
};

export default async function RegulationPage() {
  const [user, regulation] = await Promise.all([
    getSessionUser(),
    prisma.regulation.findFirst({
      where: { isPublished: true },
      orderBy: { publishedAt: "desc" },
      include: { sections: { orderBy: { order: "asc" } } },
    }),
  ]);

  const acceptance =
    user && regulation
      ? await prisma.regulationAcceptance.findUnique({
          where: { userId_regulationId: { userId: user.id, regulationId: regulation.id } },
        })
      : null;

  return (
    <div className="container-page py-12 sm:py-16">
      <PageHeader
        eyebrow="Documento ufficiale"
        title={regulation?.title ?? "Regolamento"}
        description="Leggi attentamente il regolamento. L'accettazione è obbligatoria per inviare la richiesta di whitelist e viene registrata con data, versione e utente."
        crumbs={[{ label: "Home", href: "/" }, { label: "Regolamento" }]}
        actions={
          regulation ? (
            <Badge tone="brand" dot>
              Versione {regulation.version}
            </Badge>
          ) : undefined
        }
      />

      {!regulation ? (
        <EmptyState
          icon={FileText}
          title="Regolamento non ancora pubblicato"
          description="Lo staff sta preparando il documento ufficiale. Torna presto."
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="glass rounded-2xl p-4">
              <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                <BookOpen className="h-3.5 w-3.5" /> Indice
              </p>
              <nav className="space-y-1">
                {regulation.sections.map((section, i) => (
                  <a
                    key={section.id}
                    href={`#sezione-${i + 1}`}
                    className="block rounded-lg px-2.5 py-2 text-[12.5px] leading-snug text-slate-400 transition hover:bg-white/[0.04] hover:text-white"
                  >
                    {section.title}
                  </a>
                ))}
              </nav>
              <div className="divider my-4" />
              <div className="space-y-2 text-[11px] text-slate-500">
                <p className="flex items-center gap-1.5">
                  <CalendarDays className="h-3 w-3" /> Pubblicato {formatDate(regulation.publishedAt)}
                </p>
                <p className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3" /> Documento vincolante
                </p>
              </div>
            </div>

            {user ? (
              acceptance ? (
                <div className="mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-4">
                  <p className="flex items-center gap-2 text-[12px] font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Regolamento accettato
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Versione {acceptance.version} · {formatDate(acceptance.acceptedAt, true)}
                  </p>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-4">
                  <p className="text-[12px] font-semibold text-amber-200">Non ancora accettato</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                    Potrai accettarlo durante l&apos;invio della whitelist.
                  </p>
                  <Link
                    href="/dashboard/whitelist"
                    className={buttonClass({ size: "sm", className: "mt-3 w-full" })}
                  >
                    Vai alla whitelist
                  </Link>
                </div>
              )
            ) : (
              <div className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                <p className="text-[12px] font-semibold text-slate-200">Accedi per accettare</p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  L&apos;accettazione viene salvata sul tuo profilo.
                </p>
                <Link href="/login" className={buttonClass({ variant: "secondary", size: "sm", className: "mt-3 w-full" })}>
                  Accedi con Discord
                </Link>
              </div>
            )}
          </aside>

          <div className="min-w-0 space-y-4">
            <Alert tone="info" title="Prima di leggere">
              Il regolamento si applica a tutte le aree del server, al Discord e al portale. La
              mancata conoscenza delle regole non giustifica una violazione.
            </Alert>

            {regulation.sections.map((section, i) => (
              <section
                key={section.id}
                id={`sezione-${i + 1}`}
                className="glass scroll-mt-24 rounded-2xl p-6 sm:p-7"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-brand-500/25 bg-brand-500/10 text-[12px] font-bold text-brand-300">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h2 className="text-[17px] font-semibold tracking-tight text-white sm:text-lg">
                    {section.title}
                  </h2>
                </div>
                <div className="prose-rules mt-4">
                  {section.content.split("\n\n").map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-500/20 bg-brand-500/[0.05] p-5">
              <div>
                <p className="text-[13.5px] font-semibold text-white">Pronto a entrare in città?</p>
                <p className="mt-1 text-[12.5px] text-slate-400">
                  Accedi, completa il background e invia la whitelist.
                </p>
              </div>
              <Link href={user ? "/dashboard/whitelist" : "/login?next=/dashboard/whitelist"} className={buttonClass()}>
                {user ? "Richiedi whitelist" : "Accedi con Discord"}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
