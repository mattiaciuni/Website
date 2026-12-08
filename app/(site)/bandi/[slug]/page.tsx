import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CircleHelp,
  ClipboardList,
  Clock,
  ListChecks,
  Lock,
  Users,
} from "lucide-react";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isTenderOpen, tenderAvailability } from "@/lib/tenders";
import { formatDate, humanStatus } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/layout";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tender = await prisma.tender.findUnique({
    where: { slug },
    select: { name: true, shortDescription: true },
  });
  if (!tender) return { title: "Bando non trovato" };
  return { title: `Bando ${tender.name}`, description: tender.shortDescription };
}

export default async function TenderDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [user, tender, approvedCount] = await Promise.all([
    getSessionUser(),
    prisma.tender.findUnique({
      where: { slug },
      include: { questions: { orderBy: { order: "asc" } } },
    }),
    prisma.tenderApplication.count({
      where: { tender: { slug }, status: "APPROVED" },
    }),
  ]);

  if (!tender || !tender.isActive || !["OPEN", "CLOSED"].includes(tender.status)) notFound();

  const isOpen = isTenderOpen(tender);
  const { remaining, full } = tenderAvailability(tender.slots, approvedCount);
  const canApply = isOpen && !full;

  const application = user
    ? await prisma.tenderApplication.findUnique({
        where: { tenderId_userId: { tenderId: tender.id, userId: user.id } },
        select: {
          id: true,
          applicationNumber: true,
          status: true,
          submittedAt: true,
          createdAt: true,
        },
      })
    : null;

  const requirements = tender.requirements
    .split("\n")
    .map((r) => r.trim())
    .filter(Boolean);

  const applyHref = user
    ? `/dashboard/candidature/${tender.slug}`
    : `/login?next=${encodeURIComponent(`/dashboard/candidature/${tender.slug}`)}`;

  return (
    <div className="container-page py-10 sm:py-14">
      <Link
        href="/bandi"
        className="mb-6 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Tutti i bandi
      </Link>

      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[linear-gradient(135deg,rgba(16,25,40,.95),rgba(8,11,18,.98))] p-6 sm:p-9">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-20" />
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-brand-500/15 blur-3xl" />
        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{tender.category}</Badge>
            <Badge tone={isOpen ? "success" : "neutral"} dot>
              {isOpen ? "Bando aperto" : "Bando chiuso"}
            </Badge>
            <Badge tone={full ? "warning" : "info"}>
              <Users className="h-3 w-3" />
              {full ? "Posti esauriti" : `${remaining} posti disponibili`}
            </Badge>
          </div>
          <h1 className="mt-4 text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            {tender.name}
          </h1>
          <p className="mt-3 max-w-3xl text-[14.5px] leading-relaxed text-slate-400">
            {tender.shortDescription}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {application ? (
              <Link href="/dashboard/candidature" className={buttonClass({ variant: "secondary" })}>
                <ClipboardList className="h-4 w-4" /> Gestisci la tua candidatura
              </Link>
            ) : canApply ? (
              <Link href={applyHref} className={buttonClass({ size: "lg" })}>
                Candidati ora <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <span className={buttonClass({ variant: "secondary", size: "lg", className: "pointer-events-none opacity-60" })}>
                <Lock className="h-4 w-4" />
                {full ? "Posti esauriti" : "Candidature chiuse"}
              </span>
            )}
            <Link href="/regolamento" className={buttonClass({ variant: "ghost", size: "lg" })}>
              Leggi il regolamento
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_330px]">
        <div className="space-y-6">
          <section className="glass rounded-2xl p-6">
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-white">
              <CircleHelp className="h-4 w-4 text-brand-400" /> Il bando
            </h2>
            <div className="mt-4 space-y-4 text-[14px] leading-relaxed text-slate-400">
              {tender.description.split("\n\n").map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </section>

          <section className="glass rounded-2xl p-6">
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-white">
              <ListChecks className="h-4 w-4 text-brand-400" /> Requisiti
            </h2>
            <ul className="mt-4 space-y-2.5">
              {requirements.map((req) => (
                <li key={req} className="flex items-start gap-2.5 text-[13.5px] leading-relaxed text-slate-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  {req}
                </li>
              ))}
            </ul>
            {tender.extraInfo && (
              <div className="mt-5 rounded-xl border border-brand-500/20 bg-brand-500/[0.05] p-4 text-[13px] leading-relaxed text-slate-300">
                <span className="font-semibold text-brand-200">Informazioni aggiuntive: </span>
                {tender.extraInfo}
              </div>
            )}
          </section>

          <section className="glass rounded-2xl p-6">
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-white">
              <ClipboardList className="h-4 w-4 text-brand-400" /> Cosa contiene il modulo
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
              Oltre ai dati generali (dati IC e OOC, Discord, Steam Hex, esperienza, disponibilità),
              il modulo include le seguenti domande specifiche.
            </p>
            <ol className="mt-4 space-y-2">
              {tender.questions.map((q, i) => (
                <li
                  key={q.id}
                  className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
                >
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/[0.04] text-[10px] font-bold text-slate-400">
                    {i + 1}
                  </span>
                  <div>
                    <p className="text-[13px] font-medium leading-snug text-slate-200">{q.label}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {q.fieldType === "TEXTAREA"
                        ? "Risposta aperta"
                        : q.fieldType === "URL"
                          ? "Link"
                          : q.fieldType === "NUMBER"
                            ? "Valore numerico"
                            : q.fieldType === "SELECT"
                              ? "Scelta multipla"
                              : "Testo breve"}
                      {q.required ? " · obbligatoria" : " · facoltativa"}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <div className="glass rounded-2xl p-5">
            <h3 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              Dettagli bando
            </h3>
            <dl className="mt-4 space-y-3 text-[13px]">
              {[
                { label: "Categoria", value: tender.category },
                { label: "Posti totali", value: String(tender.slots) },
                {
                  label: "Posti disponibili",
                  value: full ? "Esauriti" : String(remaining),
                },
                { label: "Approvati", value: String(approvedCount) },
                { label: "Apertura", value: tender.opensAt ? formatDate(tender.opensAt) : "Non definita" },
                { label: "Chiusura", value: tender.closesAt ? formatDate(tender.closesAt) : "Fino a esaurimento" },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between gap-3 border-b border-white/[0.05] pb-2.5 last:border-0 last:pb-0">
                  <dt className="text-slate-500">{row.label}</dt>
                  <dd className="text-right font-medium text-slate-200">{row.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {application ? (
            <div className="glass rounded-2xl p-5">
              <p className="text-[13px] font-semibold text-white">La tua candidatura</p>
              <div className="mt-3 flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[12px]">
                <span className="text-slate-500">Numero</span>
                <span className="font-mono text-slate-200">{application.applicationNumber}</span>
              </div>
              <div className="mt-2 flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[12px]">
                <span className="text-slate-500">Stato</span>
                <Badge
                  tone={
                    application.status === "APPROVED"
                      ? "success"
                      : application.status === "REJECTED"
                        ? "danger"
                        : application.status === "DRAFT"
                          ? "neutral"
                          : "warning"
                  }
                >
                  {humanStatus(application.status)}
                </Badge>
              </div>
              <Link
                href="/dashboard/candidature"
                className={buttonClass({ variant: "secondary", size: "sm", className: "mt-4 w-full" })}
              >
                Apri candidatura
              </Link>
            </div>
          ) : (
            <div className="rounded-2xl border border-brand-500/20 bg-brand-500/[0.05] p-5">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-white">
                <Clock className="h-4 w-4 text-brand-300" /> Pronto a candidarti?
              </p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-slate-400">
                Compila il modulo dedicato. Puoi salvare la bozza e riprenderla quando vuoi.
              </p>
              <Link
                href={canApply ? applyHref : "/bandi"}
                className={buttonClass({ className: "mt-3 w-full" })}
              >
                {canApply ? "Inizia candidatura" : "Torna ai bandi"}
              </Link>
              {!user && (
                <p className="mt-2 text-center text-[11px] text-slate-500">
                  Richiesto l&apos;accesso con Discord.
                </p>
              )}
            </div>
          )}

          <Alert tone="info">
            Le candidature sono numerate e visibili solo a te e allo staff competente. I dati
            allegati vengono archiviati in modo sicuro.
          </Alert>

          {tender.closesAt && isOpen && (
            <p className="flex items-center justify-center gap-1.5 text-[11.5px] text-slate-500">
              <CalendarClock className="h-3.5 w-3.5" /> Chiusura prevista {formatDate(tender.closesAt, true)}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
